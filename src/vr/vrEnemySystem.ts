/**
 * PHASE 7-ZF2: ZERO FRONTIER VRターゲット＆小型管理機械2種（造形・AI・ウェーブ進行）システム。
 * - `practice_abstract`（ファミリー／抽象練習室）では抽象ホログラムターゲット（`hologram_target`）のみ出現。
 * - `chapter1_lab`（アクションモード限定）では小型浮遊警備ドローン（`sec_drone_01`）と
 *   二足歩行巡回センチネル（`sentinel_02`）が固定3ウェーブで出現。
 * - 標準 PBR / Basic マテリアルのみ使用、全メッシュ `castShadow = false`、毎フレーム GC アロケーションゼロ。
 * - 将来の Blender 製 GLB 差し替え用 `setGlbOverrideFactory` フック対応。
 */

import * as THREE from 'three';
import {
  VR_BOSS_ATLAS_CONSTANTS,
  VR_COMBAT_CONSTANTS,
  VR_SNIPER_DRONE_CONSTANTS,
  type VrBossAttackKind,
  type VrBossHudSnapshot,
  type VrBossProfileConfig,
  type VrBossVariantId,
  type VrEnemyAiState,
  type VrEnemyKind,
  type VrEnemySnapshot,
  type VrEnemyWaveProgress,
  type VrSniperLaserRenderItem,
  type VrStageArenaDefinition,
  type VrTelegraphWaveSpec,
} from './vrCombatTypes';
import {
  VR_BOSS_PROFILES,
  applyBossAtlasDamage,
  clampPositionToStageArena,
  computeBossAtlasLaserSweepState,
  computeZeroNovaKnockbackOffset,
  createInitialBossAtlasState,
  evaluateSniperLaserLine,
  getStageArenaDefinition,
  selectNextBossAtlasAttack,
  stepBossAtlasState,
  type VrBossAtlasLogicState,
} from './vrCombatLogic';
import {
  createVrAssetModelSync,
  isVrAssetModelReady,
  preloadVrBossAtlas01Model,
  preloadVrChapter1EnemyModels,
  type VrClonedModelInstance,
} from './vrAssetModels';
import type { VrBossLaserRenderState } from './vrCombatVfx';
import { getOrCreateVrPbrTextures, type VrPbrTexturePack } from './vrPbrTextures';
import {
  VR_STAGE_CONFIG,
  type VrAccessMode,
  type VrScenePhase,
  type VrStageId,
} from './vrTypes';

// =============================================================================
// 公開インターフェース契約（Agent D 統合用）
// =============================================================================

export interface VrEnemyProjectileSpawnSpec {
  readonly attackId: string;
  readonly sourceEnemyId: string;
  readonly sourceKind: VrEnemyKind;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly dirX: number;
  readonly dirY: number;
  readonly dirZ: number;
  readonly speedMps: number;
  readonly damage: number;
  readonly hitRadiusM: number;
  readonly scale: number;
  readonly heavy: boolean;
}

export interface VrBossMissileLaunchSpec {
  readonly attackId: string;
  readonly sourceEnemyId: string;
  readonly startX: number;
  readonly startY: number;
  readonly startZ: number;
  readonly targetX: number;
  readonly targetZ: number;
  readonly impactDelaySec: number;
}

export interface VrEnemySystemCallbacks {
  readonly onEmitTelegraph?: (wave: VrTelegraphWaveSpec) => void;
  readonly onUpdateTelegraphLine?: (
    attackId: string,
    originX: number,
    originZ: number,
    dirX: number,
    dirZ: number,
    lengthM: number,
  ) => void;
  readonly onSniperAimStart?: (enemy: VrEnemySnapshot) => void;
  readonly onSniperFire?: (
    enemy: VrEnemySnapshot,
    endX: number,
    endY: number,
    endZ: number,
    blockedByMonolith: boolean,
  ) => void;
  readonly onEmitEnemyProjectile?: (spec: VrEnemyProjectileSpawnSpec) => void;
  readonly onEnemyChargeStart?: (enemy: VrEnemySnapshot, heavy: boolean) => void;
  readonly onSentinelFootstep?: (
    enemy: VrEnemySnapshot,
    distToPlayerM: number,
    footX?: number,
    footZ?: number,
  ) => void;
  readonly onEnemyDefeated?: (enemy: VrEnemySnapshot) => void;
  readonly onWaveCleared?: (
    clearedWaveIndex: number,
    nextWaveIndex: number,
  ) => void;
  readonly onWalkerSpawned?: (enemy: VrEnemySnapshot) => void;
  readonly onBossSpawned?: (
    enemy: VrEnemySnapshot,
    profile: VrBossProfileConfig,
  ) => void;
  readonly onBossLaserSweepStart?: (enemy: VrEnemySnapshot) => void;
  readonly onBossSlamImpact?: (
    enemy: VrEnemySnapshot,
    radiusM: number,
    distToPlayerM: number,
  ) => void;
  readonly onBossMissileLaunch?: (spec: VrBossMissileLaunchSpec) => void;
  readonly onBossArmorBreak?: (enemy: VrEnemySnapshot) => void;
  readonly onBossPhase2?: (enemy: VrEnemySnapshot) => void;
  readonly onBossDefeatStart?: (enemy: VrEnemySnapshot) => void;
}

export interface VrEnemyDamageResult {
  readonly hit: boolean;
  readonly defeated: boolean;
  readonly armored: boolean;
  readonly breakTriggered?: boolean;
  readonly enemy: VrEnemySnapshot | null;
}

export interface VrEnemyNovaResult {
  readonly hitCount: number;
  readonly defeatedCount: number;
  readonly hitEnemies: readonly VrEnemySnapshot[];
}

export interface VrEnemySystemHandle {
  readonly root: THREE.Group;
  setGlbOverrideFactory(
    factory: ((kind: VrEnemyKind) => THREE.Object3D | null) | null,
  ): void;
  startStageRun(params: {
    runId: number;
    stageId: VrStageId;
    accessMode: VrAccessMode;
    missionTimeSec: number;
    holdWaveAdvance?: boolean;
  }): boolean;
  advanceToNextWave(): boolean;
  stopAndClearAll(): void;
  enforceSafetyMode(phase: VrScenePhase, accessMode: VrAccessMode): void;
  getActiveEnemies(): readonly VrEnemySnapshot[];
  getWaveProgress(): VrEnemyWaveProgress;
  setExternalDamageMultiplier(mult: number): void;
  applyGlobalFlinch(flinchSec: number): void;
  getSniperLaserRenderItems(): readonly VrSniperLaserRenderItem[];
  applyDamageToEnemy(
    enemyId: string,
    damage: number,
    stunSec?: number,
    armorDamage?: number,
  ): VrEnemyDamageResult;
  applyBossArmorDamage(
    enemyId: string,
    armorDamage: number,
  ): {
    hit: boolean;
    breakTriggered: boolean;
    enemy: VrEnemySnapshot | null;
  };
  applyFlinchToEnemy(enemyId: string, flinchSec: number): boolean;
  applyEnemyKnockbackAndFlash(
    enemyId: string,
    originX: number,
    originZ: number,
    pushScale?: number,
  ): boolean;
  applyAreaNova(
    centerX: number,
    centerZ: number,
    radiusM: number,
    damage: number,
    stunSec: number,
    armorDamage?: number,
  ): VrEnemyNovaResult;
  applyAreaDamageAndFlinch(
    centerX: number,
    centerZ: number,
    radiusM: number,
    damage: number,
    flinchSec: number,
    armorDamage?: number,
  ): VrEnemyNovaResult;
  getBossHudState(): VrBossHudSnapshot | null;
  getBossLaserRenderState(): VrBossLaserRenderState | null;
  notifyReversalSucceeded(missionTimeSec: number): void;
  notifyTerminalActivated(missionTimeSec: number): void;
  update(
    dt: number,
    missionTimeSec: number,
    playerX: number,
    playerY: number,
    playerZ: number,
    playerVx?: number,
    playerVz?: number,
    enemyTimeScale?: number,
  ): void;
  dispose(): void;
}

// =============================================================================
// 内部型・定数
// =============================================================================

interface MutableEnemySnapshot {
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
  state: VrEnemyAiState;
  stunRemainingSec: number;
  flinchRemainingSec: number;
  isArmored: boolean;
  alive: boolean;
}

interface MutableWaveProgress {
  stageId: VrStageId | null;
  waveIndex: number;
  totalWaves: number;
  waveObjectiveJa: string;
  remainingTargetsInWave: number;
  allWavesEnemiesCleared: boolean;
  requiresTerminalToFinish: boolean;
  practiceReversalDone: boolean;
  awaitingNextWaveAdvance: boolean;
}

interface WaveSpawnSpec {
  readonly kind: VrEnemyKind;
  readonly x: number;
  readonly z: number;
  readonly initialDelaySec: number;
  readonly canTelegraph: boolean;
  readonly telegraphIntervalSec: number;
  readonly orbitSign: 1 | -1;
  readonly bossVariantId?: VrBossVariantId;
}

interface WaveConfig {
  readonly waveIndex: number;
  readonly objectiveJa: string;
  readonly spawns: readonly WaveSpawnSpec[];
}

interface MechProceduralTextures {
  readonly gunmetalMap: THREE.CanvasTexture;
  readonly gunmetalRoughnessMap: THREE.CanvasTexture;
  readonly gunmetalBumpMap: THREE.CanvasTexture;
  readonly carbonMap: THREE.CanvasTexture;
  readonly carbonRoughnessMap: THREE.CanvasTexture;
  readonly carbonBumpMap: THREE.CanvasTexture;
  readonly visorMap: THREE.CanvasTexture;
  readonly visorEmissiveMap: THREE.CanvasTexture;
  readonly holoCrystalMap: THREE.CanvasTexture;
  readonly holoCrystalEmissiveMap: THREE.CanvasTexture;
  readonly groundAoMap: THREE.CanvasTexture;
  readonly ownedTextures: readonly THREE.CanvasTexture[];
}

interface HologramRigParts {
  readonly corePivot: THREE.Group;
  readonly outerCrystal: THREE.Mesh;
  readonly innerCore: THREE.Mesh;
  readonly outerRingPivot: THREE.Group;
  readonly innerRingPivot: THREE.Group;
  readonly crownUpper: THREE.Mesh;
  readonly crownLower: THREE.Mesh;
  readonly beamMesh: THREE.Mesh;
  readonly coreMat: THREE.MeshStandardMaterial;
  readonly shellMat: THREE.MeshStandardMaterial;
  readonly ringMat: THREE.MeshBasicMaterial;
  readonly beamMat: THREE.MeshBasicMaterial;
  readonly pedestalArmorMat: THREE.MeshStandardMaterial;
}

interface DroneRigParts {
  readonly bodyPivot: THREE.Group;
  readonly lensMesh: THREE.Mesh;
  readonly visorRingMesh: THREE.Mesh;
  readonly leftUpperFin: THREE.Group;
  readonly rightUpperFin: THREE.Group;
  readonly leftLowerFin: THREE.Group;
  readonly rightLowerFin: THREE.Group;
  readonly thrusterGlow: THREE.Mesh;
  readonly armorMat: THREE.MeshStandardMaterial;
  readonly visorMat: THREE.MeshStandardMaterial;
  readonly accentMat: THREE.MeshStandardMaterial;
  readonly thrusterMat: THREE.MeshBasicMaterial;
}

interface SentinelRigParts {
  readonly pelvisPivot: THREE.Group;
  readonly torsoPivot: THREE.Group;
  readonly headPivot: THREE.Group;
  readonly leftVentPlate: THREE.Group;
  readonly rightVentPlate: THREE.Group;
  readonly leftShoulderPivot: THREE.Group;
  readonly rightShoulderPivot: THREE.Group;
  readonly leftElbowPivot: THREE.Group;
  readonly rightElbowPivot: THREE.Group;
  readonly leftHipPivot: THREE.Group;
  readonly rightHipPivot: THREE.Group;
  readonly leftKneePivot: THREE.Group;
  readonly rightKneePivot: THREE.Group;
  readonly leftAnklePivot: THREE.Group;
  readonly rightAnklePivot: THREE.Group;
  readonly armorMat: THREE.MeshStandardMaterial;
  readonly visorMat: THREE.MeshStandardMaterial;
  readonly coreMat: THREE.MeshStandardMaterial;
}

type SentinelAnimClipKey =
  | 'idle'
  | 'walk'
  | 'attack_shoot'
  | 'attack_shockwave'
  | 'hit';

interface SentinelAnimRig {
  readonly mixer: THREE.AnimationMixer;
  readonly animRoot: THREE.Object3D;
  readonly actions: Partial<Record<SentinelAnimClipKey, THREE.AnimationAction>>;
  readonly walkDurationSec: number;
  currentKey: SentinelAnimClipKey | null;
  prevWalkPhase01: number;
  hitReactRemainingSec: number;
  hitReactCooldownSec: number;
}

interface DroneThrusterRig {
  readonly group: THREE.Group;
  readonly rearOuterMesh: THREE.Mesh;
  readonly rearCoreMesh: THREE.Mesh;
  readonly hoverOuterMesh: THREE.Mesh;
  readonly hoverCoreMesh: THREE.Mesh;
  readonly outerMat: THREE.MeshBasicMaterial;
  readonly coreMat: THREE.MeshBasicMaterial;
}

type BossAtlasAnimClipKey =
  | 'idle'
  | 'walk'
  | 'attack_laser'
  | 'attack_slam'
  | 'attack_missile'
  | 'break'
  | 'defeat';

interface BossAtlasAnimRig {
  readonly mixer: THREE.AnimationMixer;
  readonly animRoot: THREE.Object3D;
  readonly actions: Partial<Record<BossAtlasAnimClipKey, THREE.AnimationAction>>;
  readonly headTurretNode: THREE.Object3D | null;
  readonly weaponPodNode: THREE.Object3D | null;
  readonly torsoNode: THREE.Object3D | null;
  readonly walkDurationSec: number;
  readonly laserDurationSec: number;
  readonly slamDurationSec: number;
  readonly missileDurationSec: number;
  readonly defeatDurationSec: number;
  currentKey: BossAtlasAnimClipKey | null;
  prevWalkPhase01: number;
}

interface EnemyRuntime {
  readonly id: string;
  readonly kind: VrEnemyKind;
  readonly rootGroup: THREE.Group;
  readonly modelWrapper: THREE.Group;
  readonly shadowMesh: THREE.Mesh;
  readonly ownedMaterials: THREE.Material[];
  readonly holoParts: HologramRigParts | null;
  droneParts: DroneRigParts | null;
  sentinelParts: SentinelRigParts | null;
  glbInstance: VrClonedModelInstance | null;
  sentinelAnim: SentinelAnimRig | null;
  bossAnim: BossAtlasAnimRig | null;
  bossCoreMesh: THREE.Mesh | null;
  bossCoreMat: THREE.MeshBasicMaterial | null;
  droneThruster: DroneThrusterRig | null;
  readonly snapshot: MutableEnemySnapshot;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  prevVx: number;
  prevVz: number;
  yaw: number;
  prevYaw: number;
  flightPitchX: number;
  flightRollZ: number;
  thrusterBoost01: number;
  hp: number;
  maxHp: number;
  aimHeightOffsetM: number;
  hitRadiusM: number;
  state: VrEnemyAiState;
  stateTimer: number;
  stateDuration: number;
  stunRemainingSec: number;
  flinchRemainingSec: number;
  isArmored: boolean;
  alive: boolean;
  canTelegraph: boolean;
  telegraphIntervalSec: number;
  orbitSign: 1 | -1;
  animPhase: number;
  walkCyclePhase: number;
  hitFlashTimer: number;
  novaFlashTimer: number;
  hitShakeTimer: number;
  knockbackVx: number;
  knockbackVz: number;
  knockbackTimer: number;
  defeatAnimTimer: number;
  initialAttackDelaySec: number;
  chargeSpawnMissionTimeSec: number;
  chargeImpactMissionTimeSec: number;
  chargeDirX: number;
  chargeDirZ: number;
  currentAttackId: string | null;
  baseShadowScale: number;
  sentinelAttackMode: 'plasma_burst' | 'shockwave_ring';
  sentinelLastAttackMode: 'plasma_burst' | 'shockwave_ring';
  burstRemaining: number;
  burstCooldownSec: number;
  burstShotIndex: number;
  lastFootstepIndex: number;
  orbitFlipTimerSec: number;
  bossLogic: VrBossAtlasLogicState | null;
  bossAttackKind: VrBossAttackKind;
  bossAttackIndex: number;
  bossNextCooldownSec: number;
  bossLaserCenterYaw: number;
  bossLaserSweepSoundPlayed: boolean;
  bossMissileBurstRemaining: number;
  bossMissileBurstTimerSec: number;
  bossMissileFiredCount: number;
  bossVariantId: VrBossVariantId;
  bossProfile: VrBossProfileConfig;
  bossOverclockHaloGroup: THREE.Group | null;
  sniperLaserActive: boolean;
  sniperLaserBlockedByMonolith: boolean;
  sniperLaserEndX: number;
  sniperLaserEndY: number;
  sniperLaserEndZ: number;
  sniperLaserNormalX: number;
  sniperLaserNormalZ: number;
  sniperAimCallbackFired: boolean;
}

const ARENA_MIN_CENTER_RADIUS_M = 3.45;
const ARENA_MAX_RADIUS_M = 18.6;
const ENEMY_SEPARATION_RADIUS_M = 3.0;

const HOLOGRAM_HP = 40;
const HOLOGRAM_TELEGRAPH_CHARGE_SEC = 1.35;
const HOLOGRAM_TELEGRAPH_RADIUS_M = 6.5;
const HOLOGRAM_TELEGRAPH_DAMAGE = 10;

const DRONE_HP = 110;
const DRONE_HOVER_Y = 1.35;
const DRONE_TELEGRAPH_CHARGE_SEC = 0.90;
const DRONE_TELEGRAPH_HALF_WIDTH_M = 1.05;
const DRONE_TELEGRAPH_LENGTH_M = 20.0;
const DRONE_TELEGRAPH_DAMAGE = 18;
const DRONE_ATTACK_RELEASE_SEC = 0.24;
const DRONE_RECOVERY_SEC = 0.78;
const DRONE_BOLT_SPEED_MPS = 28.0;

const SENTINEL_HP = 320;
const SENTINEL_TELEGRAPH_CHARGE_SEC = 0.95;
const SENTINEL_TELEGRAPH_RADIUS_M = 10.0;
const SENTINEL_TELEGRAPH_DAMAGE = 28;
const SENTINEL_ATTACK_RELEASE_SEC = 0.34;
const SENTINEL_RECOVERY_SEC = 1.15;
const SENTINEL_ARMOR_DAMAGE_MULT = 0.62;
const SENTINEL_VULNERABLE_DAMAGE_MULT = 1.40;
const SENTINEL_PLASMA_CHARGE_SEC = 0.88;
const SENTINEL_PLASMA_BURST_COUNT = 3;
const SENTINEL_PLASMA_BURST_INTERVAL_SEC = 0.24;
const SENTINEL_PLASMA_SPEED_MPS = 22.0;
const SENTINEL_PLASMA_DAMAGE = 16;
const SENTINEL_PLASMA_MUZZLE_Y = 1.92;
const SENTINEL_PLASMA_RECOVERY_SEC = 0.85;

const PRACTICE_STEP3_OBJECTIVE_TARGETS =
  'STEP 3/3：ターゲットを こわして ちゅうおうの たんまつ を きどうしよう！';
const PRACTICE_STEP3_OBJECTIVE_TERMINAL_ONLY =
  'あと すこし！ちゅうおうの せいぎょたんまつ を きどう して クリア！';

const PRACTICE_WAVES: readonly WaveConfig[] = [
  {
    waveIndex: 1,
    objectiveJa: 'STEP 1/3：パルスで ホログラムターゲット 3き に あてよう！',
    spawns: [
      {
        kind: 'hologram_target',
        x: -5.6,
        z: 2.6,
        initialDelaySec: 0,
        canTelegraph: false,
        telegraphIntervalSec: 0,
        orbitSign: 1,
      },
      {
        kind: 'hologram_target',
        x: 0.0,
        z: -6.0,
        initialDelaySec: 0,
        canTelegraph: false,
        telegraphIntervalSec: 0,
        orbitSign: -1,
      },
      {
        kind: 'hologram_target',
        x: 5.6,
        z: 2.6,
        initialDelaySec: 0,
        canTelegraph: false,
        telegraphIntervalSec: 0,
        orbitSign: 1,
      },
    ],
  },
  {
    waveIndex: 2,
    objectiveJa:
      'STEP 2/3：よこくは を かいひ・反転 しながら ターゲット 2き を こわそう！',
    spawns: [
      {
        kind: 'hologram_target',
        x: -5.0,
        z: 3.6,
        initialDelaySec: 1.3,
        canTelegraph: true,
        telegraphIntervalSec: 3.4,
        orbitSign: 1,
      },
      {
        kind: 'hologram_target',
        x: 5.0,
        z: 3.6,
        initialDelaySec: 3.0,
        canTelegraph: true,
        telegraphIntervalSec: 3.4,
        orbitSign: -1,
      },
    ],
  },
  {
    waveIndex: 3,
    objectiveJa: PRACTICE_STEP3_OBJECTIVE_TARGETS,
    spawns: [
      {
        kind: 'hologram_target',
        x: -6.6,
        z: 2.0,
        initialDelaySec: 1.4,
        canTelegraph: true,
        telegraphIntervalSec: 3.8,
        orbitSign: 1,
      },
      {
        kind: 'hologram_target',
        x: 0.0,
        z: -6.8,
        initialDelaySec: 2.7,
        canTelegraph: true,
        telegraphIntervalSec: 3.8,
        orbitSign: -1,
      },
      {
        kind: 'hologram_target',
        x: 6.6,
        z: 2.0,
        initialDelaySec: 4.0,
        canTelegraph: true,
        telegraphIntervalSec: 3.8,
        orbitSign: 1,
      },
    ],
  },
];

const CHAPTER1_WAVES: readonly WaveConfig[] = [
  {
    waveIndex: 1,
    objectiveJa:
      'WAVE 1/3：けいびドローン 2たい を げいげき！レーザーよこく を かいひ・反転しよう',
    spawns: [
      {
        kind: 'sec_drone_01',
        x: -6.8,
        z: -4.2,
        initialDelaySec: 0.75,
        canTelegraph: true,
        telegraphIntervalSec: 1.55,
        orbitSign: 1,
      },
      {
        kind: 'sec_drone_01',
        x: 6.8,
        z: -4.2,
        initialDelaySec: 1.45,
        canTelegraph: true,
        telegraphIntervalSec: 1.70,
        orbitSign: -1,
      },
    ],
  },
  {
    waveIndex: 2,
    objectiveJa:
      'WAVE 2/3：大型ウォーカー しゅつげん！3れんプラズマと 大リング波を 反転で きりぬけろ！',
    spawns: [
      {
        kind: 'sentinel_02',
        x: 0.0,
        z: -8.6,
        initialDelaySec: 0.70,
        canTelegraph: true,
        telegraphIntervalSec: 1.35,
        orbitSign: 1,
      },
      {
        kind: 'sec_drone_01',
        x: -9.2,
        z: -2.4,
        initialDelaySec: 0.90,
        canTelegraph: true,
        telegraphIntervalSec: 1.65,
        orbitSign: 1,
      },
      {
        kind: 'sec_drone_01',
        x: 9.2,
        z: -2.4,
        initialDelaySec: 1.65,
        canTelegraph: true,
        telegraphIntervalSec: 1.80,
        orbitSign: -1,
      },
    ],
  },
  {
    waveIndex: 3,
    objectiveJa:
      'WAVE 3/3：さいしゅう ぼうえいせん！反転で エネルギーを ためて ZERO NOVA で いっそう！',
    spawns: [
      {
        kind: 'sentinel_02',
        x: -5.8,
        z: -8.0,
        initialDelaySec: 0.65,
        canTelegraph: true,
        telegraphIntervalSec: 1.40,
        orbitSign: 1,
      },
      {
        kind: 'sentinel_02',
        x: 5.8,
        z: -8.0,
        initialDelaySec: 1.55,
        canTelegraph: true,
        telegraphIntervalSec: 1.55,
        orbitSign: -1,
      },
      {
        kind: 'sec_drone_01',
        x: -10.4,
        z: 1.4,
        initialDelaySec: 0.95,
        canTelegraph: true,
        telegraphIntervalSec: 1.75,
        orbitSign: -1,
      },
      {
        kind: 'sec_drone_01',
        x: 10.4,
        z: 1.4,
        initialDelaySec: 1.75,
        canTelegraph: true,
        telegraphIntervalSec: 1.90,
        orbitSign: 1,
      },
    ],
  },
];

const BOSS_ATLAS_WAVES: readonly WaveConfig[] = [
  {
    waveIndex: 1,
    objectiveJa:
      'BOSS：重装甲機 ATLAS-01 を 鎮圧せよ！反転＆必殺技で 装甲（ARMOR）を ぶち壊せ！',
    spawns: [
      {
        kind: 'boss_atlas_01',
        x: 0.0,
        z: -9.5,
        initialDelaySec: 2.35,
        canTelegraph: true,
        telegraphIntervalSec: 2.1,
        orbitSign: 1,
      },
    ],
  },
];

const SECTOR02_BATTLE_WAVES: readonly WaveConfig[] = [
  {
    waveIndex: 1,
    objectiveJa:
      'PHASE 1/3：電脳竹芝ベイサイド前哨戦！柱で狙撃レーザーを遮断し全5機を撃破せよ！',
    spawns: [
      {
        kind: 'sec_drone_01',
        x: -16.5,
        z: -6.5,
        initialDelaySec: 0.9,
        canTelegraph: true,
        telegraphIntervalSec: 1.75,
        orbitSign: 1,
      },
      {
        kind: 'sec_drone_01',
        x: 0.0,
        z: -13.5,
        initialDelaySec: 1.35,
        canTelegraph: true,
        telegraphIntervalSec: 1.85,
        orbitSign: -1,
      },
      {
        kind: 'sec_drone_01',
        x: 16.5,
        z: -6.5,
        initialDelaySec: 1.8,
        canTelegraph: true,
        telegraphIntervalSec: 1.9,
        orbitSign: 1,
      },
      {
        kind: 'sniper_drone_02',
        x: -24.0,
        z: -19.5,
        initialDelaySec: 1.25,
        canTelegraph: true,
        telegraphIntervalSec: VR_SNIPER_DRONE_CONSTANTS.ATTACK_INTERVAL_SEC,
        orbitSign: 1,
      },
      {
        kind: 'sniper_drone_02',
        x: 24.0,
        z: -19.5,
        initialDelaySec: 2.15,
        canTelegraph: true,
        telegraphIntervalSec: VR_SNIPER_DRONE_CONSTANTS.ATTACK_INTERVAL_SEC,
        orbitSign: -1,
      },
    ],
  },
  {
    waveIndex: 2,
    objectiveJa:
      'PHASE 2/3：暴走データリレー2基を破壊して敵バリアを解除し、全5機を制圧せよ！',
    spawns: [
      {
        kind: 'sentinel_02',
        x: -11.5,
        z: -17.5,
        initialDelaySec: 0.9,
        canTelegraph: true,
        telegraphIntervalSec: 1.5,
        orbitSign: 1,
      },
      {
        kind: 'sentinel_02',
        x: 11.5,
        z: -17.5,
        initialDelaySec: 1.65,
        canTelegraph: true,
        telegraphIntervalSec: 1.6,
        orbitSign: -1,
      },
      {
        kind: 'sniper_drone_02',
        x: -27.5,
        z: -8.5,
        initialDelaySec: 1.35,
        canTelegraph: true,
        telegraphIntervalSec: VR_SNIPER_DRONE_CONSTANTS.ATTACK_INTERVAL_SEC,
        orbitSign: 1,
      },
      {
        kind: 'sniper_drone_02',
        x: 27.5,
        z: -8.5,
        initialDelaySec: 2.25,
        canTelegraph: true,
        telegraphIntervalSec: VR_SNIPER_DRONE_CONSTANTS.ATTACK_INTERVAL_SEC,
        orbitSign: -1,
      },
      {
        kind: 'sec_drone_01',
        x: 0.0,
        z: -7.5,
        initialDelaySec: 1.9,
        canTelegraph: true,
        telegraphIntervalSec: 1.95,
        orbitSign: 1,
      },
    ],
  },
  {
    waveIndex: 3,
    objectiveJa:
      'PHASE 3/3：過電流ボス『ATLAS-01 OVERCLOCK』＋護衛ドローン2機を撃破せよ！',
    spawns: [
      {
        kind: 'boss_atlas_01',
        bossVariantId: 'atlas_01_overclock',
        x: 0.0,
        z: -14.0,
        initialDelaySec: 2.35,
        canTelegraph: true,
        telegraphIntervalSec: 1.85,
        orbitSign: 1,
      },
      {
        kind: 'sec_drone_01',
        x: -18.0,
        z: -10.0,
        initialDelaySec: 1.5,
        canTelegraph: true,
        telegraphIntervalSec: 2.1,
        orbitSign: 1,
      },
      {
        kind: 'sec_drone_01',
        x: 18.0,
        z: -10.0,
        initialDelaySec: 2.05,
        canTelegraph: true,
        telegraphIntervalSec: 2.15,
        orbitSign: -1,
      },
    ],
  },
];

// モジュール事前確保スクラッチカラー・ベクトル（毎フレーム GC ゼロ）
const SCRATCH_COLOR_A = new THREE.Color();
const SCRATCH_COLOR_B = new THREE.Color();
const SCRATCH_VEC_A = new THREE.Vector3();
const SCRATCH_VEC_B = new THREE.Vector3();
const SCRATCH_QUAT = new THREE.Quaternion();

const COLOR_CYAN_BRIGHT = new THREE.Color(0x2ef0ff);
const COLOR_CYAN_ICE = new THREE.Color(0x88f7ff);
const COLOR_WHITE_FLASH = new THREE.Color(0xe6ffff);
const COLOR_AMBER_WARN = new THREE.Color(0xff9b28);
const COLOR_ORANGE_ALERT = new THREE.Color(0xff4c18);
const COLOR_RED_HOT = new THREE.Color(0xff2a14);
const COLOR_ELECTRIC_STUN = new THREE.Color(0x4ce4ff);
const COLOR_REVERSAL_GOLD = new THREE.Color(0xffdf40);
const COLOR_REVERSAL_CYAN_FLASH = new THREE.Color(0x38f6ff);
const COLOR_PEARL_BASE = new THREE.Color(0xf4f9ff);
const COLOR_SENTINEL_VULN = new THREE.Color(0x2deeff);
const COLOR_DARK_OFF = new THREE.Color(0x162432);
const COLOR_SNIPER_ARMOR_TINT = new THREE.Color(0x9b287b);
const COLOR_SNIPER_CORE_RED = new THREE.Color(0xff1438);
const COLOR_OVERCLOCK_ARMOR_TINT = new THREE.Color(0x6e2cff);
const COLOR_OVERCLOCK_CYAN = new THREE.Color(0x24f5ff);
const COLOR_RELAY_BARRIER_TINT = new THREE.Color(0xff2e55);

// =============================================================================
// ユーティリティ関数
// =============================================================================

function clamp01(v: number): number {
  if (v <= 0) return 0;
  if (v >= 1) return 1;
  return v;
}

function clampAnisotropy(maxAnisotropy?: number): number {
  if (typeof maxAnisotropy !== 'number' || !Number.isFinite(maxAnisotropy)) {
    return 4;
  }
  return Math.max(1, Math.min(8, Math.round(maxAnisotropy)));
}

function wrapAngleRad(angle: number): number {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function stepYawToward(current: number, target: number, maxStep: number): number {
  const diff = wrapAngleRad(target - current);
  if (Math.abs(diff) <= maxStep) return target;
  return wrapAngleRad(current + Math.sign(diff) * maxStep);
}

function isEnemyKindAllowed(
  kind: VrEnemyKind,
  stageId: VrStageId | null,
  accessMode: VrAccessMode,
): boolean {
  if (accessMode === 'disabled' || stageId === null) return false;
  if (accessMode === 'family' || stageId === 'practice_abstract') {
    return kind === 'hologram_target';
  }
  if (stageId === 'chapter1_boss_atlas') {
    return accessMode === 'action' && kind === 'boss_atlas_01';
  }
  if (stageId === 'sector02_cyber_takeshiba') {
    return (
      accessMode === 'action' &&
      (kind === 'sec_drone_01' ||
        kind === 'sniper_drone_02' ||
        kind === 'sentinel_02' ||
        kind === 'boss_atlas_01')
    );
  }
  return (
    stageId === 'chapter1_lab' &&
    accessMode === 'action' &&
    (kind === 'sec_drone_01' || kind === 'sentinel_02')
  );
}

function disableShadowsRecursive(obj: THREE.Object3D): void {
  obj.traverse((child) => {
    child.castShadow = false;
    child.receiveShadow = false;
  });
}

function cloneSnapshot(enemy: EnemyRuntime): VrEnemySnapshot {
  return {
    id: enemy.snapshot.id,
    kind: enemy.snapshot.kind,
    x: enemy.snapshot.x,
    y: enemy.snapshot.y,
    z: enemy.snapshot.z,
    yaw: enemy.snapshot.yaw,
    aimHeightOffsetM: enemy.snapshot.aimHeightOffsetM,
    hitRadiusM: enemy.snapshot.hitRadiusM,
    hp: enemy.snapshot.hp,
    maxHp: enemy.snapshot.maxHp,
    state: enemy.snapshot.state,
    stunRemainingSec: enemy.snapshot.stunRemainingSec,
    flinchRemainingSec: enemy.snapshot.flinchRemainingSec,
    isArmored: enemy.snapshot.isArmored,
    alive: enemy.snapshot.alive,
  };
}

function syncEnemySnapshotInPlace(enemy: EnemyRuntime): void {
  const s = enemy.snapshot;
  s.x = enemy.x;
  s.y = enemy.y;
  s.z = enemy.z;
  s.yaw = enemy.yaw;
  s.hp = enemy.hp;
  s.state = enemy.state;
  s.stunRemainingSec = enemy.stunRemainingSec;
  s.flinchRemainingSec = enemy.flinchRemainingSec;
  s.isArmored = enemy.isArmored;
  s.alive = enemy.alive;
}

// =============================================================================
// 専用プロシージャル PBR テクスチャ生成（ガンメタル・カーボン・光学バイザー・ホログラム・接地AO）
// =============================================================================

function createCanvas2D(
  width: number,
  height: number,
): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D | null } {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return { canvas, ctx: canvas.getContext('2d') };
}

function makeCanvasTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  repeat: boolean,
  anisotropy: number,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.anisotropy = anisotropy;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

function createMechProceduralTextures(anisotropy: number): MechProceduralTextures {
  const owned: THREE.CanvasTexture[] = [];
  const register = (tex: THREE.CanvasTexture): THREE.CanvasTexture => {
    owned.push(tex);
    return tex;
  };

  // 1) ダークガンメタル機械装甲（256x256: color / roughness / bump）
  const gmSize = 256;
  const gmCol = createCanvas2D(gmSize, gmSize);
  const gmRough = createCanvas2D(gmSize, gmSize);
  const gmBump = createCanvas2D(gmSize, gmSize);
  if (gmCol.ctx && gmRough.ctx && gmBump.ctx) {
    const c = gmCol.ctx;
    const r = gmRough.ctx;
    const b = gmBump.ctx;

    const grad = c.createLinearGradient(0, 0, gmSize, gmSize);
    grad.addColorStop(0, '#2a3545');
    grad.addColorStop(0.45, '#3b4a5e');
    grad.addColorStop(0.8, '#263140');
    grad.addColorStop(1, '#334154');
    c.fillStyle = grad;
    c.fillRect(0, 0, gmSize, gmSize);

    r.fillStyle = 'rgb(98, 98, 98)';
    r.fillRect(0, 0, gmSize, gmSize);

    b.fillStyle = 'rgb(136, 136, 136)';
    b.fillRect(0, 0, gmSize, gmSize);

    // 微細ブラッシュドチタン筋
    for (let y = 0; y < gmSize; y += 2) {
      const bright = (y * 17) % 11 > 5;
      c.fillStyle = bright
        ? 'rgba(200, 224, 248, 0.045)'
        : 'rgba(10, 16, 26, 0.065)';
      c.fillRect(0, y, gmSize, 1);
      const rv = bright ? 82 : 112;
      r.fillStyle = `rgb(${rv},${rv},${rv})`;
      r.fillRect(0, y, gmSize, 2);
    }

    // パネル継ぎ目と面取りベベル
    c.fillStyle = '#141c26';
    r.fillStyle = 'rgb(176, 176, 176)';
    b.fillStyle = 'rgb(36, 36, 36)';
    const seams = [0, 64, 128, 192];
    for (let i = 0; i < seams.length; i += 1) {
      const p = seams[i];
      c.fillRect(0, p, gmSize, 3);
      r.fillRect(0, p, gmSize, 3);
      b.fillRect(0, p, gmSize, 3);
      c.fillStyle = 'rgba(176, 204, 232, 0.24)';
      c.fillRect(0, p + 3, gmSize, 1);
      b.fillStyle = 'rgb(186, 186, 186)';
      b.fillRect(0, p + 3, gmSize, 1);
      c.fillStyle = '#141c26';
      b.fillStyle = 'rgb(36, 36, 36)';
    }
    c.fillRect(126, 0, 3, gmSize);
    b.fillRect(126, 0, 3, gmSize);

    // 放熱ルーバースリット
    for (let lx = 20; lx <= 102; lx += 10) {
      c.fillStyle = '#111822';
      c.fillRect(lx, 78, 5, 36);
      b.fillStyle = 'rgb(28, 28, 28)';
      b.fillRect(lx, 78, 5, 36);
      c.fillStyle = '#536780';
      c.fillRect(lx + 5, 78, 2, 36);
      b.fillStyle = 'rgb(196, 196, 196)';
      b.fillRect(lx + 5, 78, 2, 36);
    }

    // 精密六角リベット
    const bolts: ReadonlyArray<readonly [number, number]> = [
      [14, 14],
      [114, 14],
      [142, 14],
      [242, 14],
      [14, 142],
      [114, 142],
      [142, 142],
      [242, 142],
    ];
    for (let i = 0; i < bolts.length; i += 1) {
      const [bx, by] = bolts[i];
      c.fillStyle = '#5b6f89';
      c.beginPath();
      c.arc(bx, by, 3.2, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#17202c';
      c.beginPath();
      c.arc(bx, by, 1.5, 0, Math.PI * 2);
      c.fill();
      b.fillStyle = 'rgb(210, 210, 210)';
      b.beginPath();
      b.arc(bx, by, 3.2, 0, Math.PI * 2);
      b.fill();
    }

    // 工業識別マーキング帯（控えめな安全オレンジ斜線）
    c.save();
    c.beginPath();
    c.rect(142, 198, 98, 12);
    c.clip();
    c.fillStyle = '#202b38';
    c.fillRect(142, 198, 98, 12);
    c.strokeStyle = 'rgba(249, 115, 22, 0.72)';
    c.lineWidth = 5;
    for (let sx = 132; sx < 260; sx += 16) {
      c.beginPath();
      c.moveTo(sx, 212);
      c.lineTo(sx + 10, 196);
      c.stroke();
    }
    c.restore();
  }

  // 2) カーボンファイバー関節＆油圧アクチュエータ（256x256）
  const cbSize = 256;
  const cbCol = createCanvas2D(cbSize, cbSize);
  const cbRough = createCanvas2D(cbSize, cbSize);
  const cbBump = createCanvas2D(cbSize, cbSize);
  if (cbCol.ctx && cbRough.ctx && cbBump.ctx) {
    const c = cbCol.ctx;
    const r = cbRough.ctx;
    const b = cbBump.ctx;

    c.fillStyle = '#18202c';
    c.fillRect(0, 0, cbSize, cbSize);
    r.fillStyle = 'rgb(110, 110, 110)';
    r.fillRect(0, 0, cbSize, cbSize);
    b.fillStyle = 'rgb(122, 122, 122)';
    b.fillRect(0, 0, cbSize, cbSize);

    // 斜め綾織りカーボンパターン
    const step = 16;
    for (let y = 0; y < cbSize; y += step) {
      for (let x = 0; x < cbSize; x += step) {
        const shift = ((y / step) % 2) * (step * 0.5);
        const px = (x + shift) % cbSize;
        c.fillStyle = '#2a3646';
        c.fillRect(px, y, step * 0.5 - 1, step - 2);
        c.fillStyle = '#38485c';
        c.fillRect(px, y, step * 0.5 - 1, 3);

        r.fillStyle = 'rgb(76, 76, 76)';
        r.fillRect(px, y, step * 0.5 - 1, step - 2);
        b.fillStyle = 'rgb(176, 176, 176)';
        b.fillRect(px, y, step * 0.5 - 1, step - 2);
      }
    }

    // 金属補強リング溝
    c.fillStyle = '#4e6076';
    c.fillRect(0, 120, cbSize, 12);
    c.fillStyle = '#111720';
    c.fillRect(0, 118, cbSize, 2);
    c.fillRect(0, 132, cbSize, 2);
    r.fillStyle = 'rgb(64, 64, 64)';
    r.fillRect(0, 120, cbSize, 12);
    b.fillStyle = 'rgb(212, 212, 212)';
    b.fillRect(0, 120, cbSize, 12);
  }

  // 3) 光学バイザー・複合センサーグリッド（256x256: color / emissive）
  const vsSize = 256;
  const vsCol = createCanvas2D(vsSize, vsSize);
  const vsEm = createCanvas2D(vsSize, vsSize);
  const drawVisor = (ctx: CanvasRenderingContext2D, isEmissive: boolean): void => {
    ctx.fillStyle = isEmissive ? '#180500' : '#120806';
    ctx.fillRect(0, 0, vsSize, vsSize);

    const cx = vsSize * 0.5;
    const cy = vsSize * 0.5;

    // 放射状光学レンズグラデーション
    const rad = ctx.createRadialGradient(cx, cy, 8, cx, cy, 118);
    rad.addColorStop(0, '#fff3d6');
    rad.addColorStop(0.24, '#ff7d24');
    rad.addColorStop(0.58, '#d93812');
    rad.addColorStop(0.86, '#5c1406');
    rad.addColorStop(1, '#1a0602');
    ctx.fillStyle = rad;
    ctx.fillRect(0, 0, vsSize, vsSize);

    // 六角センサーマイクログリッド
    ctx.strokeStyle = isEmissive
      ? 'rgba(255, 198, 120, 0.36)'
      : 'rgba(255, 224, 172, 0.28)';
    ctx.lineWidth = 1.4;
    const hexR = 16;
    for (let gy = 0; gy < vsSize + hexR; gy += 24) {
      for (let gx = 0; gx < vsSize + hexR; gx += 28) {
        const ox = ((Math.round(gy / 24) % 2) * 14) + gx;
        ctx.beginPath();
        for (let k = 0; k < 6; k += 1) {
          const a = (Math.PI / 3) * k;
          const hx = ox + Math.cos(a) * (hexR * 0.72);
          const hy = gy + Math.sin(a) * (hexR * 0.72);
          if (k === 0) ctx.moveTo(hx, hy);
          else ctx.lineTo(hx, hy);
        }
        ctx.closePath();
        ctx.stroke();
      }
    }

    // 同心円光学照準リング＆クロスヘア
    const ringRadii = [34, 62, 92];
    for (let i = 0; i < ringRadii.length; i += 1) {
      ctx.strokeStyle =
        i === 0 ? 'rgba(255, 248, 224, 0.88)' : 'rgba(255, 168, 88, 0.62)';
      ctx.lineWidth = i === 0 ? 3 : 2;
      ctx.beginPath();
      ctx.arc(cx, cy, ringRadii[i], 0, Math.PI * 2);
      ctx.stroke();
    }

    // スキャンライン
    ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
    for (let sy = 0; sy < vsSize; sy += 6) {
      ctx.fillRect(0, sy, vsSize, 2);
    }
  };
  if (vsCol.ctx) drawVisor(vsCol.ctx, false);
  if (vsEm.ctx) drawVisor(vsEm.ctx, true);

  // 4) ホログラムクリスタル・シアン電子グリッド（256x256: color / emissive）
  const hcSize = 256;
  const hcCol = createCanvas2D(hcSize, hcSize);
  const hcEm = createCanvas2D(hcSize, hcSize);
  const drawHoloCrystal = (
    ctx: CanvasRenderingContext2D,
    isEmissive: boolean,
  ): void => {
    const bg = ctx.createLinearGradient(0, 0, hcSize, hcSize);
    bg.addColorStop(0, isEmissive ? '#08506e' : '#189ec8');
    bg.addColorStop(0.5, isEmissive ? '#18b8e0' : '#58f2ff');
    bg.addColorStop(1, isEmissive ? '#064864' : '#168ab8');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, hcSize, hcSize);

    // 幾何学回路ライン
    ctx.strokeStyle = 'rgba(224, 253, 255, 0.72)';
    ctx.lineWidth = 2;
    for (let i = 0; i <= hcSize; i += 32) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, hcSize);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(hcSize, i);
      ctx.stroke();
    }

    // 斜めクリスタルファセット反射帯
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.lineWidth = 3;
    for (let d = -hcSize; d < hcSize * 2; d += 64) {
      ctx.beginPath();
      ctx.moveTo(d, 0);
      ctx.lineTo(d + hcSize, hcSize);
      ctx.stroke();
    }

    // ノード輝点
    ctx.fillStyle = '#ffffff';
    for (let gy = 32; gy < hcSize; gy += 64) {
      for (let gx = 32; gx < hcSize; gx += 64) {
        ctx.beginPath();
        ctx.arc(gx, gy, 5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  };
  if (hcCol.ctx) drawHoloCrystal(hcCol.ctx, false);
  if (hcEm.ctx) drawHoloCrystal(hcEm.ctx, true);

  // 5) 軽量丸影（接地 AO デカール 128x128）
  const aoSize = 128;
  const aoCanvas = createCanvas2D(aoSize, aoSize);
  if (aoCanvas.ctx) {
    const c = aoCanvas.ctx;
    c.clearRect(0, 0, aoSize, aoSize);
    const half = aoSize * 0.5;
    const grad = c.createRadialGradient(half, half, 4, half, half, half);
    grad.addColorStop(0.0, 'rgba(8, 22, 42, 0.58)');
    grad.addColorStop(0.45, 'rgba(12, 32, 58, 0.34)');
    grad.addColorStop(0.78, 'rgba(18, 46, 78, 0.11)');
    grad.addColorStop(1.0, 'rgba(18, 46, 78, 0.0)');
    c.fillStyle = grad;
    c.fillRect(0, 0, aoSize, aoSize);
  }

  return {
    gunmetalMap: register(makeCanvasTexture(gmCol.canvas, true, true, anisotropy)),
    gunmetalRoughnessMap: register(
      makeCanvasTexture(gmRough.canvas, false, true, anisotropy),
    ),
    gunmetalBumpMap: register(
      makeCanvasTexture(gmBump.canvas, false, true, anisotropy),
    ),
    carbonMap: register(makeCanvasTexture(cbCol.canvas, true, true, anisotropy)),
    carbonRoughnessMap: register(
      makeCanvasTexture(cbRough.canvas, false, true, anisotropy),
    ),
    carbonBumpMap: register(
      makeCanvasTexture(cbBump.canvas, false, true, anisotropy),
    ),
    visorMap: register(makeCanvasTexture(vsCol.canvas, true, false, anisotropy)),
    visorEmissiveMap: register(
      makeCanvasTexture(vsEm.canvas, true, false, anisotropy),
    ),
    holoCrystalMap: register(
      makeCanvasTexture(hcCol.canvas, true, true, anisotropy),
    ),
    holoCrystalEmissiveMap: register(
      makeCanvasTexture(hcEm.canvas, true, true, anisotropy),
    ),
    groundAoMap: register(
      makeCanvasTexture(aoCanvas.canvas, true, false, anisotropy),
    ),
    ownedTextures: owned,
  };
}

// =============================================================================
// 共有ジオメトリ・カタログ（生成1回・全個体再利用・disposeで完全解放）
// =============================================================================

interface SharedEnemyGeometries {
  readonly all: readonly THREE.BufferGeometry[];
  readonly groundAoGeo: THREE.BufferGeometry;

  // Hologram Target
  readonly holoPedestalGeo: THREE.BufferGeometry;
  readonly holoCollarGeo: THREE.BufferGeometry;
  readonly holoClampFinGeo: THREE.BufferGeometry;
  readonly holoEmitterLensGeo: THREE.BufferGeometry;
  readonly holoBeamGeo: THREE.BufferGeometry;
  readonly holoOuterOctaGeo: THREE.BufferGeometry;
  readonly holoInnerIcosaGeo: THREE.BufferGeometry;
  readonly holoOuterRingGeo: THREE.BufferGeometry;
  readonly holoInnerRingGeo: THREE.BufferGeometry;
  readonly holoCrownGeo: THREE.BufferGeometry;

  // SEC-DRONE-01
  readonly droneUpperShellGeo: THREE.BufferGeometry;
  readonly droneLowerShellGeo: THREE.BufferGeometry;
  readonly droneEquatorFrameGeo: THREE.BufferGeometry;
  readonly droneInnerCoreGeo: THREE.BufferGeometry;
  readonly droneDorsalFinGeo: THREE.BufferGeometry;
  readonly droneRearCowlGeo: THREE.BufferGeometry;
  readonly droneLensBezelGeo: THREE.BufferGeometry;
  readonly droneLensDomeGeo: THREE.BufferGeometry;
  readonly droneVisorRingGeo: THREE.BufferGeometry;
  readonly droneStabilizerFinGeo: THREE.BufferGeometry;
  readonly droneFinEdgeSlitGeo: THREE.BufferGeometry;
  readonly droneHingeGeo: THREE.BufferGeometry;
  readonly droneThrusterNozzleGeo: THREE.BufferGeometry;
  readonly droneThrusterGlowGeo: THREE.BufferGeometry;
  readonly droneJetOuterGeo: THREE.BufferGeometry;
  readonly droneJetCoreGeo: THREE.BufferGeometry;

  // SENTINEL-02
  readonly sentPelvisHubGeo: THREE.BufferGeometry;
  readonly sentSkirtPlateGeo: THREE.BufferGeometry;
  readonly sentChestCarapaceGeo: THREE.BufferGeometry;
  readonly sentBackPackGeo: THREE.BufferGeometry;
  readonly sentCoreHousingGeo: THREE.BufferGeometry;
  readonly sentCoreCrystalGeo: THREE.BufferGeometry;
  readonly sentVentPlateGeo: THREE.BufferGeometry;
  readonly sentHelmetGeo: THREE.BufferGeometry;
  readonly sentVisorArcGeo: THREE.BufferGeometry;
  readonly sentAntennaGeo: THREE.BufferGeometry;
  readonly sentPauldronGeo: THREE.BufferGeometry;
  readonly sentUpperArmGeo: THREE.BufferGeometry;
  readonly sentForearmGeo: THREE.BufferGeometry;
  readonly sentForearmSlitGeo: THREE.BufferGeometry;
  readonly sentThighArmorGeo: THREE.BufferGeometry;
  readonly sentThighStrutGeo: THREE.BufferGeometry;
  readonly sentKneeDrumGeo: THREE.BufferGeometry;
  readonly sentShinStrutGeo: THREE.BufferGeometry;
  readonly sentShinGuardGeo: THREE.BufferGeometry;
  readonly sentFootToeGeo: THREE.BufferGeometry;
  readonly sentFootHeelGeo: THREE.BufferGeometry;

  // ATLAS-01 Boss Core Beacon
  readonly bossCoreGeo: THREE.BufferGeometry;
  readonly bossOverclockHaloOuterGeo: THREE.BufferGeometry;
  readonly bossOverclockHaloInnerGeo: THREE.BufferGeometry;
}

function createSharedEnemyGeometries(): SharedEnemyGeometries {
  const all: THREE.BufferGeometry[] = [];
  const track = <T extends THREE.BufferGeometry>(geo: T): T => {
    all.push(geo);
    return geo;
  };

  // 接地丸影（Y = 0 平面、法線 +Y）
  const groundAoGeo = track(new THREE.CircleGeometry(1.0, 24));
  groundAoGeo.rotateX(-Math.PI * 0.5);

  // --- Hologram Target ---
  const pedPts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.64, 0.0),
    new THREE.Vector2(0.64, 0.06),
    new THREE.Vector2(0.54, 0.14),
    new THREE.Vector2(0.46, 0.24),
    new THREE.Vector2(0.34, 0.25),
    new THREE.Vector2(0.28, 0.19),
    new THREE.Vector2(0.0, 0.19),
  ];
  const holoPedestalGeo = track(new THREE.LatheGeometry(pedPts, 8));

  const holoCollarGeo = track(new THREE.TorusGeometry(0.42, 0.042, 10, 24));
  holoCollarGeo.rotateX(Math.PI * 0.5);

  const clampShape = new THREE.Shape();
  clampShape.moveTo(0.0, 0.0);
  clampShape.lineTo(0.24, 0.0);
  clampShape.lineTo(0.16, 0.28);
  clampShape.lineTo(0.04, 0.34);
  clampShape.lineTo(-0.04, 0.18);
  clampShape.closePath();
  const holoClampFinGeo = track(
    new THREE.ExtrudeGeometry(clampShape, {
      depth: 0.09,
      bevelEnabled: true,
      bevelThickness: 0.014,
      bevelSize: 0.012,
      bevelSegments: 2,
    }),
  );
  holoClampFinGeo.translate(0, 0, -0.045);

  const holoEmitterLensGeo = track(new THREE.CylinderGeometry(0.27, 0.29, 0.04, 16));
  const holoBeamGeo = track(
    new THREE.CylinderGeometry(0.46, 0.24, 1.05, 18, 1, true),
  );
  const holoOuterOctaGeo = track(new THREE.OctahedronGeometry(0.41, 0));
  const holoInnerIcosaGeo = track(new THREE.IcosahedronGeometry(0.21, 0));
  const holoOuterRingGeo = track(new THREE.TorusGeometry(0.68, 0.028, 10, 36));
  const holoInnerRingGeo = track(new THREE.TorusGeometry(0.51, 0.022, 10, 32));
  const holoCrownGeo = track(new THREE.ConeGeometry(0.16, 0.22, 4));

  // --- SEC-DRONE-01（全幅 ~0.95m・上下分割パール球体＋ガンメタル赤道フレーム＋可動フィン） ---
  const droneUpperShellGeo = track(
    new THREE.SphereGeometry(0.315, 22, 12, 0, Math.PI * 2, 0, Math.PI * 0.44),
  );
  const droneLowerShellGeo = track(
    new THREE.SphereGeometry(
      0.30,
      22,
      10,
      0,
      Math.PI * 2,
      Math.PI * 0.56,
      Math.PI * 0.44,
    ),
  );

  const eqPts = [
    new THREE.Vector2(0.25, -0.075),
    new THREE.Vector2(0.335, -0.055),
    new THREE.Vector2(0.345, -0.018),
    new THREE.Vector2(0.322, 0.0),
    new THREE.Vector2(0.345, 0.018),
    new THREE.Vector2(0.335, 0.058),
    new THREE.Vector2(0.25, 0.078),
  ];
  const droneEquatorFrameGeo = track(new THREE.LatheGeometry(eqPts, 24));
  const droneInnerCoreGeo = track(new THREE.CylinderGeometry(0.26, 0.26, 0.22, 18));

  const dorsalShape = new THREE.Shape();
  dorsalShape.moveTo(-0.14, 0.0);
  dorsalShape.lineTo(0.16, 0.0);
  dorsalShape.lineTo(0.08, 0.12);
  dorsalShape.lineTo(-0.18, 0.16);
  dorsalShape.closePath();
  const droneDorsalFinGeo = track(
    new THREE.ExtrudeGeometry(dorsalShape, {
      depth: 0.044,
      bevelEnabled: true,
      bevelThickness: 0.01,
      bevelSize: 0.01,
      bevelSegments: 2,
    }),
  );
  droneDorsalFinGeo.translate(0, 0, -0.022);
  droneDorsalFinGeo.rotateY(Math.PI * 0.5);

  const droneRearCowlGeo = track(new THREE.BoxGeometry(0.24, 0.14, 0.16));

  const bezelPts = [
    new THREE.Vector2(0.092, 0.0),
    new THREE.Vector2(0.136, 0.0),
    new THREE.Vector2(0.146, 0.045),
    new THREE.Vector2(0.124, 0.085),
    new THREE.Vector2(0.094, 0.078),
  ];
  const droneLensBezelGeo = track(new THREE.LatheGeometry(bezelPts, 20));
  droneLensBezelGeo.rotateX(Math.PI * 0.5);

  const droneLensDomeGeo = track(new THREE.SphereGeometry(0.104, 16, 12));
  droneLensDomeGeo.scale(1, 1, 0.52);

  const droneVisorRingGeo = track(new THREE.TorusGeometry(0.156, 0.012, 8, 24));

  // エアロスタビライザーフィン（+X 方向へ伸びる流線型翼、左右装着時の全幅 ~0.95m）
  const finShape = new THREE.Shape();
  finShape.moveTo(0.0, -0.048);
  finShape.lineTo(0.145, -0.028);
  finShape.lineTo(0.185, 0.032);
  finShape.lineTo(0.11, 0.072);
  finShape.lineTo(0.0, 0.048);
  finShape.closePath();
  const droneStabilizerFinGeo = track(
    new THREE.ExtrudeGeometry(finShape, {
      depth: 0.026,
      bevelEnabled: true,
      bevelThickness: 0.007,
      bevelSize: 0.007,
      bevelSegments: 2,
    }),
  );
  droneStabilizerFinGeo.translate(0, 0, -0.013);

  const droneFinEdgeSlitGeo = track(new THREE.BoxGeometry(0.125, 0.016, 0.038));
  const droneHingeGeo = track(new THREE.CylinderGeometry(0.042, 0.042, 0.09, 12));
  droneHingeGeo.rotateZ(Math.PI * 0.5);

  const nozzlePts = [
    new THREE.Vector2(0.11, 0.06),
    new THREE.Vector2(0.145, 0.0),
    new THREE.Vector2(0.12, -0.085),
    new THREE.Vector2(0.082, -0.095),
    new THREE.Vector2(0.075, -0.02),
  ];
  const droneThrusterNozzleGeo = track(new THREE.LatheGeometry(nozzlePts, 16));
  const droneThrusterGlowGeo = track(new THREE.CircleGeometry(0.105, 16));
  droneThrusterGlowGeo.rotateX(Math.PI * 0.5);

  // ドローン背面・下部スラスター噴射コーン（底面 y=0 → 先端 y=-height、軽量10分割共有ジオメトリ）
  const droneJetOuterGeo = track(new THREE.ConeGeometry(0.118, 0.58, 10, 1, true));
  droneJetOuterGeo.rotateX(Math.PI);
  droneJetOuterGeo.translate(0, -0.29, 0);

  const droneJetCoreGeo = track(new THREE.ConeGeometry(0.058, 0.36, 8, 1, true));
  droneJetCoreGeo.rotateX(Math.PI);
  droneJetCoreGeo.translate(0, -0.18, 0);

  // --- SENTINEL-02（全高 ~1.62m・二足歩行巡回センチネル） ---
  const sentPelvisHubGeo = track(new THREE.CylinderGeometry(0.20, 0.16, 0.16, 8));
  const sentSkirtPlateGeo = track(new THREE.BoxGeometry(0.16, 0.14, 0.055));

  // 面取り六角形チェスト装甲（ExtrudeGeometry）
  const chestShape = new THREE.Shape();
  chestShape.moveTo(-0.24, 0.0);
  chestShape.lineTo(0.24, 0.0);
  chestShape.lineTo(0.31, 0.24);
  chestShape.lineTo(0.23, 0.44);
  chestShape.lineTo(-0.23, 0.44);
  chestShape.lineTo(-0.31, 0.24);
  chestShape.closePath();
  const sentChestCarapaceGeo = track(
    new THREE.ExtrudeGeometry(chestShape, {
      depth: 0.30,
      bevelEnabled: true,
      bevelThickness: 0.036,
      bevelSize: 0.028,
      bevelSegments: 2,
    }),
  );
  sentChestCarapaceGeo.translate(0, 0, -0.15);

  const sentBackPackGeo = track(new THREE.BoxGeometry(0.38, 0.34, 0.16));

  const coreHousingPts = [
    new THREE.Vector2(0.072, 0.0),
    new THREE.Vector2(0.116, 0.0),
    new THREE.Vector2(0.105, 0.055),
    new THREE.Vector2(0.075, 0.055),
  ];
  const sentCoreHousingGeo = track(new THREE.LatheGeometry(coreHousingPts, 6));
  sentCoreHousingGeo.rotateX(Math.PI * 0.5);

  const sentCoreCrystalGeo = track(new THREE.CylinderGeometry(0.076, 0.076, 0.045, 6));
  sentCoreCrystalGeo.rotateX(Math.PI * 0.5);

  // 胸部可動放熱アーマーベント板（recovery / stunned で開閉）
  const ventShape = new THREE.Shape();
  ventShape.moveTo(0.0, -0.12);
  ventShape.lineTo(0.14, -0.09);
  ventShape.lineTo(0.16, 0.09);
  ventShape.lineTo(0.0, 0.12);
  ventShape.closePath();
  const sentVentPlateGeo = track(
    new THREE.ExtrudeGeometry(ventShape, {
      depth: 0.036,
      bevelEnabled: true,
      bevelThickness: 0.01,
      bevelSize: 0.008,
      bevelSegments: 2,
    }),
  );
  sentVentPlateGeo.translate(0, 0, -0.018);

  // タクティカル頭部センサーユニット
  const headShape = new THREE.Shape();
  headShape.moveTo(-0.13, 0.0);
  headShape.lineTo(0.13, 0.0);
  headShape.lineTo(0.16, 0.12);
  headShape.lineTo(0.10, 0.22);
  headShape.lineTo(-0.10, 0.22);
  headShape.lineTo(-0.16, 0.12);
  headShape.closePath();
  const sentHelmetGeo = track(
    new THREE.ExtrudeGeometry(headShape, {
      depth: 0.22,
      bevelEnabled: true,
      bevelThickness: 0.025,
      bevelSize: 0.02,
      bevelSegments: 2,
    }),
  );
  sentHelmetGeo.translate(0, 0, -0.12);

  // 曲面複合オレンジ光学バイザー（+Z 向き円弧パネル）
  const sentVisorArcGeo = track(
    new THREE.CylinderGeometry(
      0.138,
      0.138,
      0.088,
      16,
      1,
      true,
      -Math.PI * 0.34,
      Math.PI * 0.68,
    ),
  );
  const sentAntennaGeo = track(new THREE.BoxGeometry(0.024, 0.13, 0.065));

  // 重厚な面取りショルダーアーマー（ポールドロン）
  const pauldronShape = new THREE.Shape();
  pauldronShape.moveTo(-0.12, -0.06);
  pauldronShape.lineTo(0.12, -0.06);
  pauldronShape.lineTo(0.15, 0.08);
  pauldronShape.lineTo(0.05, 0.16);
  pauldronShape.lineTo(-0.10, 0.14);
  pauldronShape.closePath();
  const sentPauldronGeo = track(
    new THREE.ExtrudeGeometry(pauldronShape, {
      depth: 0.22,
      bevelEnabled: true,
      bevelThickness: 0.022,
      bevelSize: 0.018,
      bevelSegments: 2,
    }),
  );
  sentPauldronGeo.translate(0, 0, -0.11);

  const sentUpperArmGeo = track(new THREE.CylinderGeometry(0.056, 0.05, 0.24, 10));
  const sentForearmGeo = track(new THREE.BoxGeometry(0.125, 0.28, 0.155));
  const sentForearmSlitGeo = track(new THREE.BoxGeometry(0.028, 0.20, 0.036));

  // 太もも・逆関節風レッグ・足首プレート
  const sentThighArmorGeo = track(new THREE.BoxGeometry(0.145, 0.34, 0.185));
  const sentThighStrutGeo = track(new THREE.CylinderGeometry(0.058, 0.048, 0.36, 10));
  const sentKneeDrumGeo = track(new THREE.CylinderGeometry(0.072, 0.072, 0.15, 12));
  sentKneeDrumGeo.rotateZ(Math.PI * 0.5);

  const sentShinStrutGeo = track(new THREE.CylinderGeometry(0.052, 0.044, 0.40, 10));
  const sentShinGuardGeo = track(new THREE.BoxGeometry(0.125, 0.32, 0.12));
  const sentFootToeGeo = track(new THREE.BoxGeometry(0.075, 0.065, 0.20));
  const sentFootHeelGeo = track(new THREE.BoxGeometry(0.13, 0.06, 0.13));
  const bossCoreGeo = track(new THREE.SphereGeometry(0.46, 14, 10));
  const bossOverclockHaloOuterGeo = track(new THREE.TorusGeometry(2.15, 0.085, 8, 40));
  const bossOverclockHaloInnerGeo = track(new THREE.TorusGeometry(1.48, 0.06, 8, 32));

  return {
    all,
    groundAoGeo,
    holoPedestalGeo,
    holoCollarGeo,
    holoClampFinGeo,
    holoEmitterLensGeo,
    holoBeamGeo,
    holoOuterOctaGeo,
    holoInnerIcosaGeo,
    holoOuterRingGeo,
    holoInnerRingGeo,
    holoCrownGeo,
    droneUpperShellGeo,
    droneLowerShellGeo,
    droneEquatorFrameGeo,
    droneInnerCoreGeo,
    droneDorsalFinGeo,
    droneRearCowlGeo,
    droneLensBezelGeo,
    droneLensDomeGeo,
    droneVisorRingGeo,
    droneStabilizerFinGeo,
    droneFinEdgeSlitGeo,
    droneHingeGeo,
    droneThrusterNozzleGeo,
    droneThrusterGlowGeo,
    droneJetOuterGeo,
    droneJetCoreGeo,
    sentPelvisHubGeo,
    sentSkirtPlateGeo,
    sentChestCarapaceGeo,
    sentBackPackGeo,
    sentCoreHousingGeo,
    sentCoreCrystalGeo,
    sentVentPlateGeo,
    sentHelmetGeo,
    sentVisorArcGeo,
    sentAntennaGeo,
    sentPauldronGeo,
    sentUpperArmGeo,
    sentForearmGeo,
    sentForearmSlitGeo,
    sentThighArmorGeo,
    sentThighStrutGeo,
    sentKneeDrumGeo,
    sentShinStrutGeo,
    sentShinGuardGeo,
    sentFootToeGeo,
    sentFootHeelGeo,
    bossCoreGeo,
    bossOverclockHaloOuterGeo,
    bossOverclockHaloInnerGeo,
  };
}

// =============================================================================
// システム本体ファクトリ
// =============================================================================

export function createVrEnemySystem(
  parentRoot: THREE.Group,
  callbacks?: VrEnemySystemCallbacks,
  maxAnisotropy?: number,
): VrEnemySystemHandle {
  const anisotropy = clampAnisotropy(maxAnisotropy);
  const vrPbr: VrPbrTexturePack = getOrCreateVrPbrTextures(anisotropy);
  const mechTex = createMechProceduralTextures(anisotropy);
  const geos = createSharedEnemyGeometries();

  const root = new THREE.Group();
  root.name = 'VrEnemySystemRoot';
  root.visible = false;
  parentRoot.add(root);

  // 共有スタティック PBR マテリアル（インスタンス間で共有・dispose時に一括破棄）
  const sharedMaterials: THREE.Material[] = [];
  const trackSharedMat = <T extends THREE.Material>(mat: T): T => {
    sharedMaterials.push(mat);
    return mat;
  };

  const sharedGunmetalMat = trackSharedMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: mechTex.gunmetalMap,
      roughnessMap: mechTex.gunmetalRoughnessMap,
      bumpMap: mechTex.gunmetalBumpMap,
      roughness: 0.42,
      metalness: 0.72,
      bumpScale: 0.015,
      envMapIntensity: 1.08,
    }),
  );

  const sharedCarbonMat = trackSharedMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: mechTex.carbonMap,
      roughnessMap: mechTex.carbonRoughnessMap,
      bumpMap: mechTex.carbonBumpMap,
      roughness: 0.46,
      metalness: 0.56,
      bumpScale: 0.014,
      envMapIntensity: 0.96,
    }),
  );

  const sharedLabMetalMat = trackSharedMat(
    new THREE.MeshStandardMaterial({
      color: 0xd8e8f6,
      map: vrPbr.labWallMap,
      roughnessMap: vrPbr.labWallRoughnessMap,
      bumpMap: vrPbr.labWallBumpMap,
      roughness: 0.36,
      metalness: 0.44,
      bumpScale: 0.012,
      envMapIntensity: 0.98,
    }),
  );

  const sharedGroundAoMat = trackSharedMat(
    new THREE.MeshBasicMaterial({
      map: mechTex.groundAoMap,
      transparent: true,
      opacity: 0.82,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -2,
    }),
  );

  // システムランタイム状態
  let glbOverrideFactory: ((kind: VrEnemyKind) => THREE.Object3D | null) | null = null;
  let isDisposed = false;
  let isRunning = false;
  let activeRunId = 0;
  let currentPhase: VrScenePhase = 'city';
  let currentAccessMode: VrAccessMode = 'family';
  let currentStageId: VrStageId | null = null;
  let activeArenaDef: VrStageArenaDefinition = getStageArenaDefinition(null);
  let waveIndex = 1;
  let totalWaves = 3;
  let terminalActivatedCount = 0;
  let practiceReversalDone = false;
  let allWavesEnemiesCleared = false;
  let holdWaveAdvance = false;
  let awaitingNextWaveAdvance = false;
  let externalDamageMultiplier = 1.0;
  let enemySeq = 0;
  let attackSeq = 0;
  let lastKnownMissionTimeSec = 0;

  const enemies: EnemyRuntime[] = [];
  const activeEnemiesCache: VrEnemySnapshot[] = [];
  const novaCandidateIds: string[] = [];
  const sniperLaserRenderBuffer: VrSniperLaserRenderItem[] = [];

  const waveProgressCache: MutableWaveProgress = {
    stageId: null,
    waveIndex: 1,
    totalWaves: 3,
    waveObjectiveJa: '',
    remainingTargetsInWave: 0,
    allWavesEnemiesCleared: false,
    requiresTerminalToFinish: false,
    practiceReversalDone: false,
    awaitingNextWaveAdvance: false,
  };

  // ボス HUD & 熱線スイープ用ゼロアロケーションキャッシュ
  const bossHudCache: {
    -readonly [K in keyof VrBossHudSnapshot]: VrBossHudSnapshot[K];
  } = {
    active: false,
    nameJa: VR_BOSS_ATLAS_CONSTANTS.BOSS_NAME_JA,
    codeName: VR_BOSS_ATLAS_CONSTANTS.BOSS_CODE_NAME,
    hp: 0,
    maxHp: VR_BOSS_ATLAS_CONSTANTS.MAX_HP,
    armor: 0,
    maxArmor: VR_BOSS_ATLAS_CONSTANTS.MAX_ARMOR,
    isBroken: false,
    breakRemainingSec: 0,
    breakDurationSec: VR_BOSS_ATLAS_CONSTANTS.BREAK_DURATION_SEC,
    phase: 1,
    activeAttack: null,
    introBannerRemainingSec: 0,
    introBannerProgress01: 0,
    variantId: 'atlas_01_standard',
    warningBannerTitle: VR_BOSS_PROFILES.atlas_01_standard.warningBannerTitle,
    warningBannerSubtitle:
      VR_BOSS_PROFILES.atlas_01_standard.warningBannerSubtitle,
  };

  const bossLaserStateCache = {
    active: false,
    startX: 0,
    startY: 3.0,
    startZ: 0,
    endX: 0,
    endY: VR_STAGE_CONFIG.floorY + 0.04,
    endZ: 0,
    impactOnFloor: true,
  };

  // =========================================================================
  // 個体モデル生成ファクトリ（GLB差し替えフック対応 + 高精細プロシージャルPBR）
  // =========================================================================

  function createPearlArmorMaterial(owned: THREE.Material[]): THREE.MeshStandardMaterial {
    const mat = new THREE.MeshStandardMaterial({
      color: 0xf4f9ff,
      map: vrPbr.pearlPanelMap,
      roughnessMap: vrPbr.pearlPanelRoughnessMap,
      bumpMap: vrPbr.pearlPanelBumpMap,
      emissiveMap: vrPbr.pearlPanelEmissiveMap,
      emissive: new THREE.Color(0x1cbce8),
      emissiveIntensity: 0.16,
      roughness: 0.28,
      metalness: 0.26,
      bumpScale: 0.012,
      envMapIntensity: 1.06,
    });
    owned.push(mat);
    return mat;
  }

  function buildHologramVisual(
    wrapper: THREE.Group,
    owned: THREE.Material[],
  ): HologramRigParts {
    const pedestalArmorMat = createPearlArmorMaterial(owned);

    const shellMat = new THREE.MeshStandardMaterial({
      color: 0x8ef7ff,
      map: mechTex.holoCrystalMap,
      emissiveMap: mechTex.holoCrystalEmissiveMap,
      emissive: new THREE.Color(0x28ebff),
      emissiveIntensity: 1.15,
      transparent: true,
      opacity: 0.78,
      roughness: 0.16,
      metalness: 0.12,
      envMapIntensity: 1.2,
    });
    owned.push(shellMat);

    // quality-guard-ignore: glowing optical visor / energy core
    const coreMat = new THREE.MeshStandardMaterial({
      color: 0xe6fdff,
      map: mechTex.holoCrystalMap,
      emissive: new THREE.Color(0x4cf6ff),
      emissiveIntensity: 1.85,
      roughness: 0.12,
      metalness: 0.08,
    });
    owned.push(coreMat);

    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x3ef2ff,
      transparent: true,
      opacity: 0.88,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    owned.push(ringMat);

    const beamMat = new THREE.MeshBasicMaterial({
      color: 0x38eaff,
      transparent: true,
      opacity: 0.18,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    owned.push(beamMat);

    // 台座プロジェクター（接地 Y=0）
    const pedestal = new THREE.Mesh(geos.holoPedestalGeo, pedestalArmorMat);
    wrapper.add(pedestal);

    const collar = new THREE.Mesh(geos.holoCollarGeo, sharedGunmetalMat);
    collar.position.y = 0.22;
    wrapper.add(collar);

    for (let i = 0; i < 3; i += 1) {
      const a = (i * Math.PI * 2) / 3;
      const fin = new THREE.Mesh(geos.holoClampFinGeo, sharedGunmetalMat);
      fin.position.set(Math.sin(a) * 0.38, 0.04, Math.cos(a) * 0.38);
      fin.rotation.y = a - Math.PI * 0.5;
      wrapper.add(fin);
    }

    const emitterLens = new THREE.Mesh(geos.holoEmitterLensGeo, coreMat);
    emitterLens.position.y = 0.23;
    wrapper.add(emitterLens);

    const beamMesh = new THREE.Mesh(geos.holoBeamGeo, beamMat);
    beamMesh.position.y = 0.78;
    wrapper.add(beamMesh);

    // 浮遊クリスタルコア＋二重逆回転リング
    const corePivot = new THREE.Group();
    corePivot.position.y = 1.28;
    wrapper.add(corePivot);

    const outerCrystal = new THREE.Mesh(geos.holoOuterOctaGeo, shellMat);
    corePivot.add(outerCrystal);

    const innerCore = new THREE.Mesh(geos.holoInnerIcosaGeo, coreMat);
    corePivot.add(innerCore);

    const crownUpper = new THREE.Mesh(geos.holoCrownGeo, sharedLabMetalMat);
    crownUpper.position.y = 0.58;
    corePivot.add(crownUpper);

    const crownLower = new THREE.Mesh(geos.holoCrownGeo, sharedLabMetalMat);
    crownLower.position.y = -0.58;
    crownLower.rotation.x = Math.PI;
    corePivot.add(crownLower);

    const outerRingPivot = new THREE.Group();
    outerRingPivot.rotation.set(0.42, 0, 0.22);
    const outerRingMesh = new THREE.Mesh(geos.holoOuterRingGeo, ringMat);
    outerRingPivot.add(outerRingMesh);
    corePivot.add(outerRingPivot);

    const innerRingPivot = new THREE.Group();
    innerRingPivot.rotation.set(-0.56, 0, -0.34);
    const innerRingMesh = new THREE.Mesh(geos.holoInnerRingGeo, ringMat);
    innerRingPivot.add(innerRingMesh);
    corePivot.add(innerRingPivot);

    disableShadowsRecursive(wrapper);

    return {
      corePivot,
      outerCrystal,
      innerCore,
      outerRingPivot,
      innerRingPivot,
      crownUpper,
      crownLower,
      beamMesh,
      coreMat,
      shellMat,
      ringMat,
      beamMat,
      pedestalArmorMat,
    };
  }

  function buildSecDroneVisual(
    wrapper: THREE.Group,
    owned: THREE.Material[],
  ): DroneRigParts {
    const armorMat = createPearlArmorMaterial(owned);

    // quality-guard-ignore: glowing optical visor / energy core
    const visorMat = new THREE.MeshStandardMaterial({
      color: 0xffd2b8,
      map: mechTex.visorMap,
      emissiveMap: mechTex.visorEmissiveMap,
      emissive: new THREE.Color(0xff4a18),
      emissiveIntensity: 1.65,
      roughness: 0.14,
      metalness: 0.18,
      envMapIntensity: 1.25,
    });
    owned.push(visorMat);

    // quality-guard-ignore: glowing optical visor / energy core
    const accentMat = new THREE.MeshStandardMaterial({
      color: 0xff9c54,
      emissive: new THREE.Color(0xff521c),
      emissiveIntensity: 1.35,
      roughness: 0.2,
      metalness: 0.12,
    });
    owned.push(accentMat);

    const thrusterMat = new THREE.MeshBasicMaterial({
      map: vrPbr.softGlowMap,
      color: 0x38eeff,
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    owned.push(thrusterMat);

    const bodyPivot = new THREE.Group();
    bodyPivot.position.y = DRONE_HOVER_Y;
    wrapper.add(bodyPivot);

    // パールホワイト上下分割シェル
    const upperShell = new THREE.Mesh(geos.droneUpperShellGeo, armorMat);
    upperShell.position.y = 0.032;
    bodyPivot.add(upperShell);

    const lowerShell = new THREE.Mesh(geos.droneLowerShellGeo, armorMat);
    lowerShell.position.y = -0.026;
    bodyPivot.add(lowerShell);

    // ダークガンメタル赤道フレーム＆カーボン内部コア
    const equator = new THREE.Mesh(geos.droneEquatorFrameGeo, sharedGunmetalMat);
    bodyPivot.add(equator);

    const innerCore = new THREE.Mesh(geos.droneInnerCoreGeo, sharedCarbonMat);
    bodyPivot.add(innerCore);

    // 背部スタビライザーアンテナ＆排気カウル
    const dorsalFin = new THREE.Mesh(geos.droneDorsalFinGeo, sharedGunmetalMat);
    dorsalFin.position.set(0, 0.31, -0.04);
    bodyPivot.add(dorsalFin);

    const rearCowl = new THREE.Mesh(geos.droneRearCowlGeo, sharedGunmetalMat);
    rearCowl.position.set(0, 0.0, -0.29);
    bodyPivot.add(rearCowl);

    // 正面（+Z）赤オレンジ単眼光学レンズ＆バイザーリング
    const bezel = new THREE.Mesh(geos.droneLensBezelGeo, sharedGunmetalMat);
    bezel.position.set(0, 0.0, 0.255);
    bodyPivot.add(bezel);

    const lensMesh = new THREE.Mesh(geos.droneLensDomeGeo, visorMat);
    lensMesh.position.set(0, 0.0, 0.315);
    bodyPivot.add(lensMesh);

    const visorRingMesh = new THREE.Mesh(geos.droneVisorRingGeo, accentMat);
    visorRingMesh.position.set(0, 0.0, 0.325);
    bodyPivot.add(visorRingMesh);

    // 左右可動スタビライザーフィン 2対（全幅 ~0.95m）
    const makeFinAssembly = (sideSign: 1 | -1, yOffset: number): THREE.Group => {
      const pivot = new THREE.Group();
      pivot.position.set(sideSign * 0.29, yOffset, -0.02);

      const hinge = new THREE.Mesh(geos.droneHingeGeo, sharedCarbonMat);
      pivot.add(hinge);

      const finMesh = new THREE.Mesh(geos.droneStabilizerFinGeo, armorMat);
      if (sideSign < 0) {
        finMesh.scale.x = -1;
      }
      finMesh.position.x = sideSign * 0.012;
      pivot.add(finMesh);

      const slitMesh = new THREE.Mesh(geos.droneFinEdgeSlitGeo, accentMat);
      slitMesh.position.set(sideSign * 0.095, 0.014, 0.0);
      pivot.add(slitMesh);

      bodyPivot.add(pivot);
      return pivot;
    };

    const leftUpperFin = makeFinAssembly(1, 0.095);
    const rightUpperFin = makeFinAssembly(-1, 0.095);
    const leftLowerFin = makeFinAssembly(1, -0.095);
    const rightLowerFin = makeFinAssembly(-1, -0.095);

    // 下部スラスターノズル＆プラズマ発光
    const thrusterNozzle = new THREE.Mesh(
      geos.droneThrusterNozzleGeo,
      sharedGunmetalMat,
    );
    thrusterNozzle.position.y = -0.32;
    bodyPivot.add(thrusterNozzle);

    const thrusterGlow = new THREE.Mesh(geos.droneThrusterGlowGeo, thrusterMat);
    thrusterGlow.position.y = -0.41;
    bodyPivot.add(thrusterGlow);

    disableShadowsRecursive(wrapper);

    return {
      bodyPivot,
      lensMesh,
      visorRingMesh,
      leftUpperFin,
      rightUpperFin,
      leftLowerFin,
      rightLowerFin,
      thrusterGlow,
      armorMat,
      visorMat,
      accentMat,
      thrusterMat,
    };
  }

  function buildSentinelVisual(
    wrapper: THREE.Group,
    owned: THREE.Material[],
  ): SentinelRigParts {
    const armorMat = createPearlArmorMaterial(owned);

    // quality-guard-ignore: glowing optical visor / energy core
    const visorMat = new THREE.MeshStandardMaterial({
      color: 0xffd6b0,
      map: mechTex.visorMap,
      emissiveMap: mechTex.visorEmissiveMap,
      emissive: new THREE.Color(0xff6b18),
      emissiveIntensity: 1.55,
      roughness: 0.14,
      metalness: 0.2,
      side: THREE.DoubleSide,
      envMapIntensity: 1.25,
    });
    owned.push(visorMat);

    // quality-guard-ignore: glowing optical visor / energy core
    const coreMat = new THREE.MeshStandardMaterial({
      color: 0xffe4be,
      map: mechTex.visorMap,
      emissiveMap: mechTex.visorEmissiveMap,
      emissive: new THREE.Color(0xff7d1a),
      emissiveIntensity: 1.65,
      roughness: 0.14,
      metalness: 0.15,
    });
    owned.push(coreMat);

    // 骨盤ハブ（Y = 0.78m、頭頂 ~1.62m）
    const pelvisPivot = new THREE.Group();
    pelvisPivot.position.y = 0.78;
    wrapper.add(pelvisPivot);

    const pelvisHub = new THREE.Mesh(geos.sentPelvisHubGeo, sharedCarbonMat);
    pelvisPivot.add(pelvisHub);

    const frontSkirt = new THREE.Mesh(geos.sentSkirtPlateGeo, sharedGunmetalMat);
    frontSkirt.position.set(0, -0.02, 0.17);
    pelvisPivot.add(frontSkirt);

    const rearSkirt = new THREE.Mesh(geos.sentSkirtPlateGeo, sharedGunmetalMat);
    rearSkirt.position.set(0, -0.02, -0.17);
    pelvisPivot.add(rearSkirt);

    // 胴体（胸部パール装甲＋リアクターコア＋開閉アーマーベント）
    const torsoPivot = new THREE.Group();
    torsoPivot.position.y = 0.11;
    pelvisPivot.add(torsoPivot);

    const chest = new THREE.Mesh(geos.sentChestCarapaceGeo, armorMat);
    torsoPivot.add(chest);

    const backPack = new THREE.Mesh(geos.sentBackPackGeo, sharedGunmetalMat);
    backPack.position.set(0, 0.24, -0.21);
    torsoPivot.add(backPack);

    const coreHousing = new THREE.Mesh(geos.sentCoreHousingGeo, sharedGunmetalMat);
    coreHousing.position.set(0, 0.23, 0.165);
    torsoPivot.add(coreHousing);

    const coreCrystal = new THREE.Mesh(geos.sentCoreCrystalGeo, coreMat);
    coreCrystal.position.set(0, 0.23, 0.205);
    torsoPivot.add(coreCrystal);

    // 左右アーマーベント板（recovery/stunned で開いて弱点露出を視覚化）
    const leftVentPlate = new THREE.Group();
    leftVentPlate.position.set(0.14, 0.23, 0.18);
    const leftVentMesh = new THREE.Mesh(geos.sentVentPlateGeo, sharedGunmetalMat);
    leftVentPlate.add(leftVentMesh);
    torsoPivot.add(leftVentPlate);

    const rightVentPlate = new THREE.Group();
    rightVentPlate.position.set(-0.14, 0.23, 0.18);
    const rightVentMesh = new THREE.Mesh(geos.sentVentPlateGeo, sharedGunmetalMat);
    rightVentMesh.scale.x = -1;
    rightVentPlate.add(rightVentMesh);
    torsoPivot.add(rightVentPlate);

    // 頭部センサーユニット（頭頂 Y ≈ 0.78 + 0.11 + 0.48 + 0.25 = 1.62m）
    const headPivot = new THREE.Group();
    headPivot.position.set(0, 0.47, 0.02);
    torsoPivot.add(headPivot);

    const helmet = new THREE.Mesh(geos.sentHelmetGeo, armorMat);
    headPivot.add(helmet);

    const visorArc = new THREE.Mesh(geos.sentVisorArcGeo, visorMat);
    visorArc.position.set(0, 0.11, 0.03);
    headPivot.add(visorArc);

    for (const sign of [-1, 1]) {
      const ant = new THREE.Mesh(geos.sentAntennaGeo, sharedGunmetalMat);
      ant.position.set(sign * 0.11, 0.24, -0.02);
      ant.rotation.x = -0.22;
      headPivot.add(ant);
    }

    // 左右アーム（肩ポールドロン＋上腕＋肘＋前腕ガントレット）
    const buildArm = (
      sideSign: 1 | -1,
    ): { shoulder: THREE.Group; elbow: THREE.Group } => {
      const shoulder = new THREE.Group();
      shoulder.position.set(sideSign * 0.34, 0.36, 0.0);
      torsoPivot.add(shoulder);

      const pauldron = new THREE.Mesh(geos.sentPauldronGeo, armorMat);
      pauldron.position.set(sideSign * 0.04, 0.04, 0.0);
      if (sideSign < 0) pauldron.scale.x = -1;
      shoulder.add(pauldron);

      const upperArm = new THREE.Mesh(geos.sentUpperArmGeo, sharedCarbonMat);
      upperArm.position.set(sideSign * 0.04, -0.14, 0.0);
      shoulder.add(upperArm);

      const elbow = new THREE.Group();
      elbow.position.set(sideSign * 0.04, -0.27, 0.0);
      shoulder.add(elbow);

      const forearm = new THREE.Mesh(geos.sentForearmGeo, sharedGunmetalMat);
      forearm.position.set(0, -0.13, 0.02);
      elbow.add(forearm);

      const slit = new THREE.Mesh(geos.sentForearmSlitGeo, coreMat);
      slit.position.set(sideSign * 0.068, -0.13, 0.04);
      elbow.add(slit);

      return { shoulder, elbow };
    };

    const leftArm = buildArm(1);
    const rightArm = buildArm(-1);

    // 左右逆関節風二足レッグ（股関節 → 膝ドラム → 脛ガード → 足首ツインフット）
    const buildLeg = (
      sideSign: 1 | -1,
    ): { hip: THREE.Group; knee: THREE.Group; ankle: THREE.Group } => {
      const hip = new THREE.Group();
      hip.position.set(sideSign * 0.19, -0.05, 0.0);
      pelvisPivot.add(hip);

      const thighStrut = new THREE.Mesh(geos.sentThighStrutGeo, sharedCarbonMat);
      thighStrut.position.set(0, -0.17, 0.03);
      thighStrut.rotation.x = -0.14;
      hip.add(thighStrut);

      const thighArmor = new THREE.Mesh(geos.sentThighArmorGeo, armorMat);
      thighArmor.position.set(sideSign * 0.01, -0.16, 0.05);
      thighArmor.rotation.x = -0.14;
      hip.add(thighArmor);

      const knee = new THREE.Group();
      knee.position.set(0, -0.35, 0.06);
      hip.add(knee);

      const kneeDrum = new THREE.Mesh(geos.sentKneeDrumGeo, sharedGunmetalMat);
      knee.add(kneeDrum);

      const shinStrut = new THREE.Mesh(geos.sentShinStrutGeo, sharedCarbonMat);
      shinStrut.position.set(0, -0.18, -0.05);
      shinStrut.rotation.x = 0.22;
      knee.add(shinStrut);

      const shinGuard = new THREE.Mesh(geos.sentShinGuardGeo, armorMat);
      shinGuard.position.set(0, -0.16, 0.01);
      shinGuard.rotation.x = 0.16;
      knee.add(shinGuard);

      const ankle = new THREE.Group();
      ankle.position.set(0, -0.35, -0.07);
      knee.add(ankle);

      // ツイントゥ前足＋ヒールスタビライザー（底面 Y ≈ 0.00m 厳密接地）
      const innerToe = new THREE.Mesh(geos.sentFootToeGeo, sharedGunmetalMat);
      innerToe.position.set(-0.048, 0.0, 0.09);
      ankle.add(innerToe);

      const outerToe = new THREE.Mesh(geos.sentFootToeGeo, sharedGunmetalMat);
      outerToe.position.set(0.048, 0.0, 0.09);
      ankle.add(outerToe);

      const heel = new THREE.Mesh(geos.sentFootHeelGeo, sharedCarbonMat);
      heel.position.set(0, 0.0, -0.05);
      ankle.add(heel);

      return { hip, knee, ankle };
    };

    const leftLeg = buildLeg(1);
    const rightLeg = buildLeg(-1);

    disableShadowsRecursive(wrapper);

    return {
      pelvisPivot,
      torsoPivot,
      headPivot,
      leftVentPlate,
      rightVentPlate,
      leftShoulderPivot: leftArm.shoulder,
      rightShoulderPivot: rightArm.shoulder,
      leftElbowPivot: leftArm.elbow,
      rightElbowPivot: rightArm.elbow,
      leftHipPivot: leftLeg.hip,
      rightHipPivot: rightLeg.hip,
      leftKneePivot: leftLeg.knee,
      rightKneePivot: rightLeg.knee,
      leftAnklePivot: leftLeg.ankle,
      rightAnklePivot: rightLeg.ankle,
      armorMat,
      visorMat,
      coreMat,
    };
  }

  function buildBossAtlasFallbackVisual(
    wrapper: THREE.Group,
    owned: THREE.Material[],
  ): void {
    // GLB 非同期読込完了までの短時間プレースホルダー（共有PBRテクスチャ使用・ロード完了後即差し替え）
    const armorMat = createPearlArmorMaterial(owned);
    const hull = new THREE.Mesh(geos.sentChestCarapaceGeo, sharedGunmetalMat);
    hull.position.set(0, 1.9, 0);
    hull.scale.set(3.2, 2.8, 3.0);
    hull.castShadow = false;
    hull.receiveShadow = false;
    wrapper.add(hull);

    const turret = new THREE.Mesh(geos.sentHelmetGeo, armorMat);
    turret.position.set(0, 3.25, 0.35);
    turret.scale.set(3.0, 2.5, 2.6);
    turret.castShadow = false;
    turret.receiveShadow = false;
    wrapper.add(turret);

    const legCoords: ReadonlyArray<readonly [number, number]> = [
      [-1.85, 1.35],
      [1.85, 1.35],
      [-1.85, -1.35],
      [1.85, -1.35],
    ];
    for (let i = 0; i < legCoords.length; i += 1) {
      const [lx, lz] = legCoords[i];
      const leg = new THREE.Mesh(geos.sentShinStrutGeo, sharedCarbonMat);
      leg.position.set(lx, 0.95, lz);
      leg.scale.set(2.4, 4.6, 2.4);
      leg.castShadow = false;
      leg.receiveShadow = false;
      wrapper.add(leg);
    }
  }

  function attachBossCoreBeacon(
    targetParent: THREE.Object3D,
    owned: THREE.Material[],
    attachToTorsoBone: boolean,
  ): { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial } {
    const mat = new THREE.MeshBasicMaterial({
      color: 0x38f6ff,
      map: vrPbr.softGlowMap,
      transparent: true,
      opacity: 0.0,
      blending: THREE.NormalBlending,
      depthWrite: false,
      toneMapped: false,
    });
    owned.push(mat);
    const mesh = new THREE.Mesh(geos.bossCoreGeo, mat);
    mesh.name = 'AtlasBossCoreBeacon';
    if (attachToTorsoBone) {
      mesh.position.set(0, 0.15, 0.92);
    } else {
      mesh.position.set(0, 2.45, 1.05);
    }
    mesh.visible = false;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.renderOrder = 32;
    targetParent.add(mesh);
    return { mesh, mat };
  }

  function applySniperDroneMaterialTint(glb: VrClonedModelInstance): void {
    const mats = glb.materials;
    for (let i = 0; i < mats.length; i += 1) {
      const rec = mats[i];
      const nameLower = rec.material.name.toLowerCase();
      const isCore =
        nameLower.includes('emiss') ||
        nameLower.includes('glow') ||
        nameLower.includes('core') ||
        nameLower.includes('eye') ||
        nameLower.includes('lens') ||
        nameLower.includes('light') ||
        rec.baseEmissiveIntensity > 0.45;
      if (isCore) {
        rec.baseColor.copy(COLOR_SNIPER_CORE_RED);
        rec.baseEmissive.copy(COLOR_SNIPER_CORE_RED);
        rec.baseEmissiveIntensity = Math.max(1.85, rec.baseEmissiveIntensity * 1.45);
      } else {
        rec.baseColor.lerp(COLOR_SNIPER_ARMOR_TINT, 0.72);
        rec.baseEmissive.copy(COLOR_SNIPER_ARMOR_TINT);
        rec.baseEmissiveIntensity = Math.max(0.32, rec.baseEmissiveIntensity);
      }
      rec.material.color.copy(rec.baseColor);
      rec.material.emissive.copy(rec.baseEmissive);
      rec.material.emissiveIntensity = rec.baseEmissiveIntensity;
    }
  }

  function applyOverclockBossMaterialTint(glb: VrClonedModelInstance): void {
    const mats = glb.materials;
    for (let i = 0; i < mats.length; i += 1) {
      const rec = mats[i];
      const nameLower = rec.material.name.toLowerCase();
      const isCore =
        nameLower.includes('emiss') ||
        nameLower.includes('glow') ||
        nameLower.includes('core') ||
        nameLower.includes('eye') ||
        nameLower.includes('light') ||
        rec.baseEmissiveIntensity > 0.45;
      if (isCore) {
        rec.baseColor.copy(COLOR_OVERCLOCK_CYAN);
        rec.baseEmissive.copy(COLOR_OVERCLOCK_CYAN);
        rec.baseEmissiveIntensity = Math.max(1.65, rec.baseEmissiveIntensity * 1.5);
      } else {
        rec.baseColor.lerp(COLOR_OVERCLOCK_ARMOR_TINT, 0.56);
        rec.baseEmissive.copy(COLOR_OVERCLOCK_ARMOR_TINT);
        rec.baseEmissiveIntensity = Math.max(0.28, rec.baseEmissiveIntensity * 1.25);
      }
      rec.material.color.copy(rec.baseColor);
      rec.material.emissive.copy(rec.baseEmissive);
      rec.material.emissiveIntensity = rec.baseEmissiveIntensity;
    }
  }

  function attachBossOverclockHaloRig(
    targetParent: THREE.Object3D,
    owned: THREE.Material[],
    attachedToTorso: boolean,
  ): THREE.Group {
    const group = new THREE.Group();
    group.name = 'BossOverclockHaloRig';
    group.position.set(0, attachedToTorso ? 0.55 : 2.95, attachedToTorso ? -1.15 : -1.25);

    const outerMat = new THREE.MeshBasicMaterial({
      color: 0x24f5ff,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
    });
    const innerMat = new THREE.MeshBasicMaterial({
      color: 0xba3bff,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    });
    owned.push(outerMat, innerMat);

    const outerMesh = new THREE.Mesh(geos.bossOverclockHaloOuterGeo, outerMat);
    outerMesh.castShadow = false;
    outerMesh.receiveShadow = false;
    outerMesh.renderOrder = 26;
    group.add(outerMesh);

    const innerMesh = new THREE.Mesh(geos.bossOverclockHaloInnerGeo, innerMat);
    innerMesh.rotation.y = Math.PI * 0.18;
    innerMesh.castShadow = false;
    innerMesh.receiveShadow = false;
    innerMesh.renderOrder = 27;
    group.add(innerMesh);

    targetParent.add(group);
    return group;
  }

  function spawnEnemyFromSpec(spec: WaveSpawnSpec): EnemyRuntime | null {
    if (!isEnemyKindAllowed(spec.kind, currentStageId, currentAccessMode)) {
      return null;
    }

    const bossVariantId: VrBossVariantId =
      spec.kind === 'boss_atlas_01'
        ? (spec.bossVariantId ?? 'atlas_01_standard')
        : 'atlas_01_standard';
    const bossProfile = VR_BOSS_PROFILES[bossVariantId];

    enemySeq += 1;
    const id = `${spec.kind}_${activeRunId}_w${waveIndex}_${enemySeq}`;

    const rootGroup = new THREE.Group();
    rootGroup.name = `VrEnemy_${id}`;
    rootGroup.position.set(spec.x, VR_STAGE_CONFIG.floorY, spec.z);

    const modelWrapper = new THREE.Group();
    modelWrapper.name = `VrEnemyModel_${id}`;
    rootGroup.add(modelWrapper);

    // 接地丸影 AO デカール（全個体共通・ATLAS-01 は 4.5m 四脚フットプリントへ拡張）
    const baseShadowScale =
      spec.kind === 'boss_atlas_01'
        ? 3.6
        : spec.kind === 'hologram_target'
          ? 0.92
          : spec.kind === 'sentinel_02'
            ? 1.52
            : spec.kind === 'sniper_drone_02'
              ? 0.86
              : 0.78;
    const shadowMesh = new THREE.Mesh(geos.groundAoGeo, sharedGroundAoMat);
    shadowMesh.position.y = 0.015;
    shadowMesh.scale.set(baseShadowScale, 1, baseShadowScale);
    shadowMesh.castShadow = false;
    shadowMesh.receiveShadow = false;
    rootGroup.add(shadowMesh);

    const ownedMaterials: THREE.Material[] = [];
    let holoParts: HologramRigParts | null = null;
    let droneParts: DroneRigParts | null = null;
    let sentinelParts: SentinelRigParts | null = null;
    let glbInstance: VrClonedModelInstance | null = null;

    let sentinelAnim: SentinelAnimRig | null = null;
    let bossAnim: BossAtlasAnimRig | null = null;
    let bossCoreMesh: THREE.Mesh | null = null;
    let bossCoreMat: THREE.MeshBasicMaterial | null = null;
    let bossOverclockHaloGroup: THREE.Group | null = null;
    let droneThruster: DroneThrusterRig | null = null;

    // 外部テスト用 GLB フックを最優先し、未指定時は実 GLB を適用（未読込時はプロシージャルでフォールバック）
    const overrideObj = glbOverrideFactory ? glbOverrideFactory(spec.kind) : null;
    if (overrideObj) {
      disableShadowsRecursive(overrideObj);
      modelWrapper.add(overrideObj);
    } else if (spec.kind === 'hologram_target') {
      holoParts = buildHologramVisual(modelWrapper, ownedMaterials);
    } else if (spec.kind === 'sec_drone_01' || spec.kind === 'sniper_drone_02') {
      glbInstance = createVrAssetModelSync('sec_drone_01');
      if (glbInstance) {
        if (spec.kind === 'sniper_drone_02') {
          applySniperDroneMaterialTint(glbInstance);
        }
        modelWrapper.add(glbInstance.root);
        droneThruster = attachDroneThrusterRig(modelWrapper, ownedMaterials);
        if (spec.kind === 'sniper_drone_02' && droneThruster) {
          droneThruster.outerMat.color.setHex(0xff2a6d);
          droneThruster.coreMat.color.setHex(0xff80a8);
        }
      } else {
        droneParts = buildSecDroneVisual(modelWrapper, ownedMaterials);
        if (spec.kind === 'sniper_drone_02') {
          droneParts.armorMat.color.lerp(COLOR_SNIPER_ARMOR_TINT, 0.72);
          droneParts.visorMat.emissive.copy(COLOR_SNIPER_CORE_RED);
          droneParts.accentMat.emissive.copy(COLOR_SNIPER_CORE_RED);
        }
        void preloadVrChapter1EnemyModels();
      }
    } else if (spec.kind === 'boss_atlas_01') {
      glbInstance = createVrAssetModelSync('boss_atlas_01');
      if (glbInstance) {
        if (bossProfile.variantId === 'atlas_01_overclock') {
          applyOverclockBossMaterialTint(glbInstance);
        }
        modelWrapper.add(glbInstance.root);
        bossAnim = createBossAtlasAnimRig(glbInstance);
        const coreParent = bossAnim?.torsoNode ?? modelWrapper;
        const core = attachBossCoreBeacon(
          coreParent,
          ownedMaterials,
          bossAnim?.torsoNode !== null,
        );
        bossCoreMesh = core.mesh;
        bossCoreMat = core.mat;
        if (bossProfile.hasOverclockRing) {
          bossOverclockHaloGroup = attachBossOverclockHaloRig(
            coreParent,
            ownedMaterials,
            bossAnim?.torsoNode !== null,
          );
        }
      } else {
        buildBossAtlasFallbackVisual(modelWrapper, ownedMaterials);
        const core = attachBossCoreBeacon(modelWrapper, ownedMaterials, false);
        bossCoreMesh = core.mesh;
        bossCoreMat = core.mat;
        if (bossProfile.hasOverclockRing) {
          bossOverclockHaloGroup = attachBossOverclockHaloRig(
            modelWrapper,
            ownedMaterials,
            false,
          );
        }
        void preloadVrBossAtlas01Model();
      }
    } else {
      glbInstance = createVrAssetModelSync('sentinel_02');
      if (glbInstance) {
        modelWrapper.add(glbInstance.root);
        sentinelAnim = createSentinelAnimRig(glbInstance);
      } else {
        sentinelParts = buildSentinelVisual(modelWrapper, ownedMaterials);
        void preloadVrChapter1EnemyModels();
      }
    }

    root.add(rootGroup);

    const maxHp =
      spec.kind === 'boss_atlas_01'
        ? bossProfile.maxHp
        : spec.kind === 'hologram_target'
          ? HOLOGRAM_HP
          : spec.kind === 'sniper_drone_02'
            ? VR_SNIPER_DRONE_CONSTANTS.HP
            : spec.kind === 'sec_drone_01'
              ? DRONE_HP
              : SENTINEL_HP;
    const aimHeightOffsetM =
      spec.kind === 'boss_atlas_01'
        ? 2.45
        : spec.kind === 'hologram_target'
          ? 1.28
          : spec.kind === 'sniper_drone_02'
            ? VR_SNIPER_DRONE_CONSTANTS.HOVER_Y
            : spec.kind === 'sec_drone_01'
              ? DRONE_HOVER_Y
              : 1.75;
    const hitRadiusM =
      spec.kind === 'boss_atlas_01'
        ? 2.55
        : spec.kind === 'hologram_target'
          ? 0.72
          : spec.kind === 'sniper_drone_02'
            ? 0.80
            : spec.kind === 'sec_drone_01'
              ? 0.72
              : 1.15;

    const initialYaw = Math.atan2(
      VR_STAGE_CONFIG.spawnPose.x - spec.x,
      VR_STAGE_CONFIG.spawnPose.z - spec.z,
    );
    rootGroup.rotation.y = initialYaw;
    modelWrapper.scale.set(0.05, 0.05, 0.05);

    const isArmored = spec.kind === 'sentinel_02' || spec.kind === 'boss_atlas_01';
    const spawnDuration =
      spec.kind === 'boss_atlas_01'
        ? 0.55
        : spec.kind === 'sentinel_02'
          ? 0.42
          : 0.34;
    const bossLogic =
      spec.kind === 'boss_atlas_01'
        ? createInitialBossAtlasState(bossProfile.maxHp, bossProfile.maxArmor)
        : null;

    const snapshot: MutableEnemySnapshot = {
      id,
      kind: spec.kind,
      x: spec.x,
      y: VR_STAGE_CONFIG.floorY,
      z: spec.z,
      yaw: initialYaw,
      aimHeightOffsetM,
      hitRadiusM,
      hp: maxHp,
      maxHp,
      state: 'spawn',
      stunRemainingSec: 0,
      flinchRemainingSec: 0,
      isArmored,
      alive: true,
    };

    const initialWalkPhase = enemySeq * 0.9;
    const runtime: EnemyRuntime = {
      id,
      kind: spec.kind,
      rootGroup,
      modelWrapper,
      shadowMesh,
      ownedMaterials,
      holoParts,
      droneParts,
      sentinelParts,
      glbInstance,
      sentinelAnim,
      bossAnim,
      bossCoreMesh,
      bossCoreMat,
      droneThruster,
      snapshot,
      x: spec.x,
      y: VR_STAGE_CONFIG.floorY,
      z: spec.z,
      vx: 0,
      vz: 0,
      prevVx: 0,
      prevVz: 0,
      yaw: initialYaw,
      prevYaw: initialYaw,
      flightPitchX: 0,
      flightRollZ: 0,
      thrusterBoost01: 0,
      hp: maxHp,
      maxHp,
      aimHeightOffsetM,
      hitRadiusM,
      state: 'spawn',
      stateTimer: 0,
      stateDuration: spawnDuration,
      stunRemainingSec: 0,
      flinchRemainingSec: 0,
      isArmored,
      alive: true,
      canTelegraph: spec.canTelegraph,
      telegraphIntervalSec: spec.telegraphIntervalSec,
      orbitSign: spec.orbitSign,
      animPhase: enemySeq * 1.37,
      walkCyclePhase: initialWalkPhase,
      hitFlashTimer: 0,
      novaFlashTimer: 0,
      hitShakeTimer: 0,
      knockbackVx: 0,
      knockbackVz: 0,
      knockbackTimer: 0,
      defeatAnimTimer: 0,
      initialAttackDelaySec: spec.initialDelaySec,
      chargeSpawnMissionTimeSec: 0,
      chargeImpactMissionTimeSec: 0,
      chargeDirX: Math.sin(initialYaw),
      chargeDirZ: Math.cos(initialYaw),
      currentAttackId: null,
      baseShadowScale,
      sentinelAttackMode: 'plasma_burst',
      sentinelLastAttackMode: 'shockwave_ring',
      burstRemaining: 0,
      burstCooldownSec: 0,
      burstShotIndex: 0,
      lastFootstepIndex: Math.floor(initialWalkPhase / Math.PI),
      orbitFlipTimerSec: 2.6 + (enemySeq % 3) * 0.7,
      bossLogic,
      bossAttackKind: 'laser_sweep',
      bossAttackIndex: 0,
      bossNextCooldownSec: Math.max(0.95, 2.1 / bossProfile.tempoScale),
      bossLaserCenterYaw: initialYaw,
      bossLaserSweepSoundPlayed: false,
      bossMissileBurstRemaining: 0,
      bossMissileBurstTimerSec: 0,
      bossMissileFiredCount: 0,
      bossVariantId,
      bossProfile,
      bossOverclockHaloGroup,
      sniperLaserActive: false,
      sniperLaserBlockedByMonolith: false,
      sniperLaserEndX: spec.x,
      sniperLaserEndY: aimHeightOffsetM,
      sniperLaserEndZ: spec.z,
      sniperLaserNormalX: 0,
      sniperLaserNormalZ: 0,
      sniperAimCallbackFired: false,
    };

    enemies.push(runtime);
    if (spec.kind === 'boss_atlas_01') {
      callbacks?.onBossSpawned?.(cloneSnapshot(runtime), bossProfile);
    }
    return runtime;
  }

  // =========================================================================
  // SENTINEL-02 AnimationMixer ＆ SEC-DRONE-01 スラスター噴射ビルダー
  // =========================================================================

  function findClipByCanonicalName(
    clips: readonly THREE.AnimationClip[],
    targetName: string,
  ): THREE.AnimationClip | null {
    const exact = clips.find((c) => c.name === targetName);
    if (exact) return exact;
    const lower = targetName.toLowerCase();
    return clips.find((c) => c.name.trim().toLowerCase() === lower) ?? null;
  }

  function createSentinelAnimRig(
    glb: VrClonedModelInstance,
  ): SentinelAnimRig | null {
    if (!glb.animations || glb.animations.length === 0) {
      return null;
    }

    const mixer = new THREE.AnimationMixer(glb.animationRoot);
    const actions: Partial<Record<SentinelAnimClipKey, THREE.AnimationAction>> = {};

    const clipDefs: ReadonlyArray<readonly [SentinelAnimClipKey, string]> = [
      ['idle', 'Idle'],
      ['walk', 'Walk'],
      ['attack_shoot', 'Attack_Shoot'],
      ['attack_shockwave', 'Attack_Shockwave'],
      ['hit', 'Hit'],
    ];

    let foundCount = 0;
    let walkDurationSec = 1.2;
    for (let i = 0; i < clipDefs.length; i += 1) {
      const [key, name] = clipDefs[i];
      const clip = findClipByCanonicalName(glb.animations, name);
      if (!clip) continue;
      const action = mixer.clipAction(clip);
      actions[key] = action;
      foundCount += 1;
      if (key === 'walk' && clip.duration > 0.05) {
        walkDurationSec = clip.duration;
      }
    }

    if (foundCount === 0) {
      mixer.stopAllAction();
      mixer.uncacheRoot(glb.animationRoot);
      return null;
    }

    const rig: SentinelAnimRig = {
      mixer,
      animRoot: glb.animationRoot,
      actions,
      walkDurationSec,
      currentKey: null,
      prevWalkPhase01: 0,
      hitReactRemainingSec: 0,
      hitReactCooldownSec: 0,
    };

    const initialKey: SentinelAnimClipKey = actions.idle
      ? 'idle'
      : actions.walk
        ? 'walk'
        : (Object.keys(actions)[0] as SentinelAnimClipKey);
    transitionSentinelAnim(rig, initialKey, 0.01, true);
    mixer.update(0);
    return rig;
  }

  function disposeSentinelAnimRig(anim: SentinelAnimRig | null): void {
    if (!anim) return;
    anim.mixer.stopAllAction();
    anim.mixer.uncacheRoot(anim.animRoot);
  }

  function transitionSentinelAnim(
    anim: SentinelAnimRig,
    nextKey: SentinelAnimClipKey,
    fadeSec: number,
    forceRestart = false,
  ): void {
    const resolvedKey: SentinelAnimClipKey = anim.actions[nextKey]
      ? nextKey
      : anim.actions.idle
        ? 'idle'
        : anim.currentKey ?? 'idle';
    const nextAction = anim.actions[resolvedKey];
    if (!nextAction) return;

    if (!forceRestart && anim.currentKey === resolvedKey) {
      return;
    }

    const prevAction =
      anim.currentKey !== null ? anim.actions[anim.currentKey] : undefined;

    const isOneShot =
      resolvedKey === 'attack_shoot' ||
      resolvedKey === 'attack_shockwave' ||
      resolvedKey === 'hit';
    if (isOneShot) {
      nextAction.setLoop(THREE.LoopOnce, 1);
      nextAction.clampWhenFinished = true;
    } else {
      nextAction.setLoop(THREE.LoopRepeat, Infinity);
      nextAction.clampWhenFinished = false;
    }

    nextAction.enabled = true;
    nextAction.setEffectiveTimeScale(1.0);
    nextAction.setEffectiveWeight(1.0);
    nextAction.reset();

    if (prevAction && prevAction !== nextAction && fadeSec > 0.01) {
      nextAction.play();
      prevAction.crossFadeTo(nextAction, fadeSec, false);
    } else {
      if (prevAction && prevAction !== nextAction) {
        prevAction.stop();
      }
      nextAction.play();
    }

    if (resolvedKey === 'walk') {
      anim.prevWalkPhase01 = 0;
    }
    anim.currentKey = resolvedKey;
  }

  function attachDroneThrusterRig(
    parent: THREE.Group,
    ownedMaterials: THREE.Material[],
  ): DroneThrusterRig {
    const group = new THREE.Group();
    group.name = 'VrDroneGlbThrusterJetGroup';

    const outerMat = new THREE.MeshBasicMaterial({
      color: 0x1eeeff,
      map: vrPbr.softGlowMap,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const coreMat = new THREE.MeshBasicMaterial({
      color: 0xe6ffff,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    ownedMaterials.push(outerMat, coreMat);

    // 背面メイン推進スラスター（-Z 後方へ噴射）
    const rearOuterMesh = new THREE.Mesh(geos.droneJetOuterGeo, outerMat);
    rearOuterMesh.position.set(0, -0.04, -0.52);
    rearOuterMesh.rotation.set(Math.PI * 0.5, 0, 0);
    rearOuterMesh.castShadow = false;
    rearOuterMesh.receiveShadow = false;
    rearOuterMesh.renderOrder = 28;
    group.add(rearOuterMesh);

    const rearCoreMesh = new THREE.Mesh(geos.droneJetCoreGeo, coreMat);
    rearCoreMesh.position.set(0, -0.04, -0.50);
    rearCoreMesh.rotation.set(Math.PI * 0.5, 0, 0);
    rearCoreMesh.castShadow = false;
    rearCoreMesh.receiveShadow = false;
    rearCoreMesh.renderOrder = 29;
    group.add(rearCoreMesh);

    // 下部ホバーリフトスラスター（-Y 下方へ噴射）
    const hoverOuterMesh = new THREE.Mesh(geos.droneJetOuterGeo, outerMat);
    hoverOuterMesh.position.set(0, -0.44, -0.04);
    hoverOuterMesh.scale.set(0.82, 0.74, 0.82);
    hoverOuterMesh.castShadow = false;
    hoverOuterMesh.receiveShadow = false;
    hoverOuterMesh.renderOrder = 28;
    group.add(hoverOuterMesh);

    const hoverCoreMesh = new THREE.Mesh(geos.droneJetCoreGeo, coreMat);
    hoverCoreMesh.position.set(0, -0.42, -0.04);
    hoverCoreMesh.scale.set(0.75, 0.68, 0.75);
    hoverCoreMesh.castShadow = false;
    hoverCoreMesh.receiveShadow = false;
    hoverCoreMesh.renderOrder = 29;
    group.add(hoverCoreMesh);

    parent.add(group);
    return {
      group,
      rearOuterMesh,
      rearCoreMesh,
      hoverOuterMesh,
      hoverCoreMesh,
      outerMat,
      coreMat,
    };
  }

  // =========================================================================
  // ATLAS-01 17ボーン・7クリップ AnimationMixer ビルダー＆制御
  // =========================================================================

  function createBossAtlasAnimRig(
    glb: VrClonedModelInstance,
  ): BossAtlasAnimRig | null {
    if (!glb.animations || glb.animations.length === 0) {
      return null;
    }

    const mixer = new THREE.AnimationMixer(glb.animationRoot);
    const actions: Partial<Record<BossAtlasAnimClipKey, THREE.AnimationAction>> = {};
    const clipDefs: ReadonlyArray<readonly [BossAtlasAnimClipKey, string]> = [
      ['idle', 'Idle'],
      ['walk', 'Walk'],
      ['attack_laser', 'Attack_Laser'],
      ['attack_slam', 'Attack_Slam'],
      ['attack_missile', 'Attack_Missile'],
      ['break', 'Break'],
      ['defeat', 'Defeat'],
    ];

    let foundCount = 0;
    let walkDurationSec = 1.4;
    let laserDurationSec = 2.4;
    let slamDurationSec = 1.8;
    let missileDurationSec = 1.8;
    let defeatDurationSec = 2.0;

    for (let i = 0; i < clipDefs.length; i += 1) {
      const [key, name] = clipDefs[i];
      const clip = findClipByCanonicalName(glb.animations, name);
      if (!clip) continue;
      const action = mixer.clipAction(clip);
      actions[key] = action;
      foundCount += 1;
      if (clip.duration > 0.05) {
        if (key === 'walk') walkDurationSec = clip.duration;
        else if (key === 'attack_laser') laserDurationSec = clip.duration;
        else if (key === 'attack_slam') slamDurationSec = clip.duration;
        else if (key === 'attack_missile') missileDurationSec = clip.duration;
        else if (key === 'defeat') defeatDurationSec = clip.duration;
      }
    }

    if (foundCount === 0) {
      mixer.stopAllAction();
      mixer.uncacheRoot(glb.animationRoot);
      return null;
    }

    let headTurretNode: THREE.Object3D | null = null;
    let weaponPodNode: THREE.Object3D | null = null;
    let torsoNode: THREE.Object3D | null = null;
    glb.animationRoot.traverse((obj) => {
      const norm = obj.name.trim().toLowerCase();
      if (norm === 'head_turret' || norm.includes('head_turret')) {
        headTurretNode = obj;
      } else if (norm === 'weapon_pod' || norm.includes('weapon_pod')) {
        weaponPodNode = obj;
      } else if (norm === 'torso' && torsoNode === null) {
        torsoNode = obj;
      }
    });

    const rig: BossAtlasAnimRig = {
      mixer,
      animRoot: glb.animationRoot,
      actions,
      headTurretNode,
      weaponPodNode,
      torsoNode,
      walkDurationSec,
      laserDurationSec,
      slamDurationSec,
      missileDurationSec,
      defeatDurationSec,
      currentKey: null,
      prevWalkPhase01: 0,
    };

    const initialKey: BossAtlasAnimClipKey = actions.idle
      ? 'idle'
      : actions.walk
        ? 'walk'
        : (Object.keys(actions)[0] as BossAtlasAnimClipKey);
    transitionBossAtlasAnim(rig, initialKey, 0.01, true);
    mixer.update(0);
    return rig;
  }

  function disposeBossAtlasAnimRig(anim: BossAtlasAnimRig | null): void {
    if (!anim) return;
    anim.mixer.stopAllAction();
    anim.mixer.uncacheRoot(anim.animRoot);
  }

  function transitionBossAtlasAnim(
    anim: BossAtlasAnimRig,
    nextKey: BossAtlasAnimClipKey,
    fadeSec: number,
    forceRestart = false,
  ): void {
    const resolvedKey: BossAtlasAnimClipKey = anim.actions[nextKey]
      ? nextKey
      : anim.actions.idle
        ? 'idle'
        : anim.currentKey ?? 'idle';
    const nextAction = anim.actions[resolvedKey];
    if (!nextAction) return;

    if (!forceRestart && anim.currentKey === resolvedKey) {
      return;
    }

    const prevAction =
      anim.currentKey !== null ? anim.actions[anim.currentKey] : undefined;

    const isOneShot =
      resolvedKey === 'attack_laser' ||
      resolvedKey === 'attack_slam' ||
      resolvedKey === 'attack_missile' ||
      resolvedKey === 'defeat';
    if (isOneShot) {
      nextAction.setLoop(THREE.LoopOnce, 1);
      nextAction.clampWhenFinished = true;
    } else {
      nextAction.setLoop(THREE.LoopRepeat, Infinity);
      nextAction.clampWhenFinished = false;
    }

    nextAction.enabled = true;
    nextAction.setEffectiveTimeScale(1.0);
    nextAction.setEffectiveWeight(1.0);
    nextAction.reset();

    if (prevAction && prevAction !== nextAction && fadeSec > 0.01) {
      nextAction.play();
      prevAction.crossFadeTo(nextAction, fadeSec, false);
    } else {
      if (prevAction && prevAction !== nextAction) {
        prevAction.stop();
      }
      nextAction.play();
    }

    if (resolvedKey === 'walk') {
      anim.prevWalkPhase01 = 0;
    }
    anim.currentKey = resolvedKey;
  }

  // =========================================================================
  // ウェーブ管理・進捗キャッシュ更新（ゼロアロケーション）
  // =========================================================================

  function getWavesForStage(stageId: VrStageId): readonly WaveConfig[] {
    if (stageId === 'practice_abstract') return PRACTICE_WAVES;
    if (stageId === 'chapter1_boss_atlas') return BOSS_ATLAS_WAVES;
    if (stageId === 'sector02_cyber_takeshiba') return SECTOR02_BATTLE_WAVES;
    return CHAPTER1_WAVES;
  }

  function rebuildActiveEnemiesCache(): void {
    activeEnemiesCache.length = 0;
    for (let i = 0; i < enemies.length; i += 1) {
      const e = enemies[i];
      if (e.alive && e.state !== 'defeated') {
        syncEnemySnapshotInPlace(e);
        activeEnemiesCache.push(e.snapshot);
      }
    }
  }

  function countAliveEnemies(): number {
    let count = 0;
    for (let i = 0; i < enemies.length; i += 1) {
      if (enemies[i].alive && enemies[i].state !== 'defeated') {
        count += 1;
      }
    }
    return count;
  }

  function syncWaveProgressCache(): void {
    const aliveCount = countAliveEnemies();
    const isPractice = currentStageId === 'practice_abstract';
    const isPracticeFinalWave = isPractice && waveIndex === totalWaves;
    const needsTerminal = isPracticeFinalWave && terminalActivatedCount === 0;

    let objectiveJa = '';
    if (currentStageId !== null) {
      const waves = getWavesForStage(currentStageId);
      const currentCfg = waves[Math.min(Math.max(0, waveIndex - 1), waves.length - 1)];
      objectiveJa = currentCfg ? currentCfg.objectiveJa : '';
      if (isPracticeFinalWave) {
        objectiveJa =
          aliveCount === 0 && needsTerminal
            ? PRACTICE_STEP3_OBJECTIVE_TERMINAL_ONLY
            : PRACTICE_STEP3_OBJECTIVE_TARGETS;
      }
    }

    waveProgressCache.stageId = currentStageId;
    waveProgressCache.waveIndex = waveIndex;
    waveProgressCache.totalWaves = totalWaves;
    waveProgressCache.waveObjectiveJa = objectiveJa;
    waveProgressCache.remainingTargetsInWave = aliveCount;
    waveProgressCache.allWavesEnemiesCleared = allWavesEnemiesCleared;
    waveProgressCache.requiresTerminalToFinish = needsTerminal;
    waveProgressCache.practiceReversalDone = practiceReversalDone;
    waveProgressCache.awaitingNextWaveAdvance = awaitingNextWaveAdvance;
  }

  function tryPromoteEnemyToGlb(e: EnemyRuntime): void {
    if (
      e.glbInstance !== null ||
      glbOverrideFactory !== null ||
      !e.alive ||
      e.state === 'defeated'
    ) {
      return;
    }
    if (
      e.kind !== 'sec_drone_01' &&
      e.kind !== 'sniper_drone_02' &&
      e.kind !== 'sentinel_02' &&
      e.kind !== 'boss_atlas_01'
    ) {
      return;
    }
    const modelKey =
      e.kind === 'sniper_drone_02' ? 'sec_drone_01' : e.kind;
    if (!isVrAssetModelReady(modelKey)) {
      return;
    }
    const glb = createVrAssetModelSync(modelKey);
    if (!glb) return;

    while (e.modelWrapper.children.length > 0) {
      e.modelWrapper.remove(e.modelWrapper.children[0]);
    }
    if (e.bossCoreMesh && e.bossCoreMesh.parent) {
      e.bossCoreMesh.parent.remove(e.bossCoreMesh);
    }
    e.bossCoreMesh = null;
    e.bossCoreMat = null;
    if (e.bossOverclockHaloGroup && e.bossOverclockHaloGroup.parent) {
      e.bossOverclockHaloGroup.parent.remove(e.bossOverclockHaloGroup);
    }
    e.bossOverclockHaloGroup = null;
    for (let m = 0; m < e.ownedMaterials.length; m += 1) {
      e.ownedMaterials[m].dispose();
    }
    e.ownedMaterials.length = 0;
    e.droneParts = null;
    e.sentinelParts = null;
    disposeSentinelAnimRig(e.sentinelAnim);
    e.sentinelAnim = null;
    disposeBossAtlasAnimRig(e.bossAnim);
    e.bossAnim = null;
    e.droneThruster = null;
    e.glbInstance = glb;
    if (e.kind === 'sniper_drone_02') {
      applySniperDroneMaterialTint(glb);
    } else if (
      e.kind === 'boss_atlas_01' &&
      e.bossProfile.variantId === 'atlas_01_overclock'
    ) {
      applyOverclockBossMaterialTint(glb);
    }
    e.modelWrapper.add(glb.root);
    if (e.kind === 'sentinel_02') {
      e.sentinelAnim = createSentinelAnimRig(glb);
    } else if (e.kind === 'sec_drone_01' || e.kind === 'sniper_drone_02') {
      e.droneThruster = attachDroneThrusterRig(e.modelWrapper, e.ownedMaterials);
      if (e.kind === 'sniper_drone_02' && e.droneThruster) {
        e.droneThruster.outerMat.color.setHex(0xff2a6d);
        e.droneThruster.coreMat.color.setHex(0xff80a8);
      }
    } else if (e.kind === 'boss_atlas_01') {
      e.bossAnim = createBossAtlasAnimRig(glb);
      const coreParent = e.bossAnim?.torsoNode ?? e.modelWrapper;
      const core = attachBossCoreBeacon(
        coreParent,
        e.ownedMaterials,
        e.bossAnim?.torsoNode !== null,
      );
      e.bossCoreMesh = core.mesh;
      e.bossCoreMat = core.mat;
      if (e.bossProfile.hasOverclockRing) {
        e.bossOverclockHaloGroup = attachBossOverclockHaloRig(
          coreParent,
          e.ownedMaterials,
          e.bossAnim?.torsoNode !== null,
        );
      }
    }
  }

  function disposeSingleEnemyRuntime(e: EnemyRuntime): void {
    root.remove(e.rootGroup);
    if (e.sentinelAnim) {
      disposeSentinelAnimRig(e.sentinelAnim);
      e.sentinelAnim = null;
    }
    if (e.bossAnim) {
      disposeBossAtlasAnimRig(e.bossAnim);
      e.bossAnim = null;
    }
    if (e.bossCoreMesh && e.bossCoreMesh.parent) {
      e.bossCoreMesh.parent.remove(e.bossCoreMesh);
    }
    e.bossCoreMesh = null;
    e.bossCoreMat = null;
    if (e.bossOverclockHaloGroup && e.bossOverclockHaloGroup.parent) {
      e.bossOverclockHaloGroup.parent.remove(e.bossOverclockHaloGroup);
    }
    e.bossOverclockHaloGroup = null;
    e.droneThruster = null;
    if (e.glbInstance) {
      e.glbInstance.dispose();
      e.glbInstance = null;
    }
    for (let m = 0; m < e.ownedMaterials.length; m += 1) {
      e.ownedMaterials[m].dispose();
    }
    e.ownedMaterials.length = 0;
  }

  function clearEnemyInstances(): void {
    for (let i = 0; i < enemies.length; i += 1) {
      disposeSingleEnemyRuntime(enemies[i]);
    }
    enemies.length = 0;
    activeEnemiesCache.length = 0;
    sniperLaserRenderBuffer.length = 0;
    bossHudCache.active = false;
    bossLaserStateCache.active = false;
  }

  function pruneFinishedDefeatedEnemies(): void {
    let writeIdx = 0;
    for (let i = 0; i < enemies.length; i += 1) {
      const e = enemies[i];
      const dur =
        e.kind === 'boss_atlas_01'
          ? 8.5
          : e.kind === 'sentinel_02'
            ? 0.65
            : 0.55;
      if (!e.alive && e.state === 'defeated' && e.defeatAnimTimer >= dur) {
        disposeSingleEnemyRuntime(e);
        continue;
      }
      if (writeIdx !== i) {
        enemies[writeIdx] = e;
      }
      writeIdx += 1;
    }
    enemies.length = writeIdx;
  }

  function spawnWave(targetWaveIndex: number): void {
    if (!currentStageId || !isRunning) return;
    if (currentAccessMode === 'disabled') return;
    if (currentAccessMode === 'family' && currentStageId !== 'practice_abstract') {
      return;
    }

    const waves = getWavesForStage(currentStageId);
    const cfg = waves[targetWaveIndex - 1];
    if (!cfg) return;

    waveIndex = cfg.waveIndex;
    totalWaves = waves.length;
    awaitingNextWaveAdvance = false;

    // すでに消滅完了した旧個体だけを片付け、直近撃破のパワーダウン演出は自然に最後まで再生させる
    pruneFinishedDefeatedEnemies();

    let firstWalker: EnemyRuntime | null = null;
    for (let i = 0; i < cfg.spawns.length; i += 1) {
      const spawned = spawnEnemyFromSpec(cfg.spawns[i]);
      if (spawned && spawned.kind === 'sentinel_02' && firstWalker === null) {
        firstWalker = spawned;
      }
    }

    rebuildActiveEnemiesCache();
    syncWaveProgressCache();

    if (firstWalker !== null) {
      callbacks?.onWalkerSpawned?.(cloneSnapshot(firstWalker));
    }
  }

  function evaluateWaveProgression(): void {
    if (!isRunning || !currentStageId || allWavesEnemiesCleared) {
      syncWaveProgressCache();
      return;
    }

    const aliveCount = countAliveEnemies();
    if (aliveCount > 0) {
      syncWaveProgressCache();
      return;
    }

    if (waveIndex < totalWaves) {
      if (
        holdWaveAdvance &&
        (currentStageId === 'chapter1_lab' ||
          (currentStageId === 'sector02_cyber_takeshiba' && waveIndex === 2))
      ) {
        if (!awaitingNextWaveAdvance) {
          awaitingNextWaveAdvance = true;
          syncWaveProgressCache();
          callbacks?.onWaveCleared?.(waveIndex, waveIndex + 1);
        }
        return;
      }
      if (currentStageId === 'sector02_cyber_takeshiba') {
        callbacks?.onWaveCleared?.(waveIndex, waveIndex + 1);
      }
      spawnWave(waveIndex + 1);
      return;
    }

    // 最終ウェーブのターゲット全滅済み
    if (currentStageId === 'practice_abstract') {
      if (terminalActivatedCount > 0) {
        allWavesEnemiesCleared = true;
      }
    } else if (
      currentStageId === 'chapter1_boss_atlas' ||
      currentStageId === 'sector02_cyber_takeshiba'
    ) {
      // ATLAS-01 撃破崩れ落ち演出（Defeat クリップ + 連続爆発）を 1.65s 見せてからリザルト遷移
      let bossCollapseDone = true;
      for (let i = 0; i < enemies.length; i += 1) {
        const e = enemies[i];
        if (e.kind === 'boss_atlas_01' && e.defeatAnimTimer < 1.65) {
          bossCollapseDone = false;
          break;
        }
      }
      if (bossCollapseDone) {
        allWavesEnemiesCleared = true;
      }
    } else {
      allWavesEnemiesCleared = true;
    }

    syncWaveProgressCache();
  }

  // =========================================================================
  // 予告波（Telegraph Wave）発火ヘルパー
  // =========================================================================

  function beginSentinelPlasmaCharge(
    enemy: EnemyRuntime,
    missionTimeSec: number,
    playerX: number,
    playerZ: number,
  ): void {
    enemy.sentinelAttackMode = 'plasma_burst';
    enemy.sentinelLastAttackMode = 'plasma_burst';
    enemy.state = 'telegraph_charge';
    enemy.stateTimer = 0;
    enemy.stateDuration = SENTINEL_PLASMA_CHARGE_SEC;
    enemy.chargeSpawnMissionTimeSec = missionTimeSec;
    enemy.chargeImpactMissionTimeSec = missionTimeSec + SENTINEL_PLASMA_CHARGE_SEC;
    enemy.burstRemaining = SENTINEL_PLASMA_BURST_COUNT;
    enemy.burstCooldownSec = 0;
    enemy.burstShotIndex = 0;

    attackSeq += 1;
    const attackId = `zf_plasma_tele_${activeRunId}_${attackSeq}_${enemy.id}`;
    enemy.currentAttackId = attackId;

    const dx = playerX - enemy.x;
    const dz = playerZ - enemy.z;
    const dist = Math.hypot(dx, dz);
    let dirX = Math.sin(enemy.yaw);
    let dirZ = Math.cos(enemy.yaw);
    if (dist > 0.001) {
      dirX = dx / dist;
      dirZ = dz / dist;
      enemy.yaw = Math.atan2(dirX, dirZ);
    }
    enemy.chargeDirX = dirX;
    enemy.chargeDirZ = dirZ;

    syncEnemySnapshotInPlace(enemy);
    callbacks?.onEnemyChargeStart?.(cloneSnapshot(enemy), false);

    // 砲撃発射 0.88 秒前から 3 段階テレグラフ（床照準ライン＋敵周囲収束リング→金/シアン閃光）を発火
    // 実際の被弾ダメージは発射されるプラズマ弾側で計算するため、ライン予告波は damage: 0 とする
    const waveSpec: VrTelegraphWaveSpec = {
      attackId,
      sourceEnemyId: enemy.id,
      sourceKind: enemy.kind,
      shape: 'line',
      strength: 'normal',
      originX: enemy.x,
      originY: VR_STAGE_CONFIG.floorY,
      originZ: enemy.z,
      dirX,
      dirZ,
      radiusM: 1.15,
      lengthM: 22.0,
      spawnMissionTimeSec: missionTimeSec,
      impactMissionTimeSec: missionTimeSec + SENTINEL_PLASMA_CHARGE_SEC,
      damage: 0,
    };
    callbacks?.onEmitTelegraph?.(waveSpec);
  }

  function emitSentinelPlasmaShot(
    enemy: EnemyRuntime,
    playerX: number,
    playerY: number,
    playerZ: number,
    playerVx: number,
    playerVz: number,
  ): void {
    const shotIdx = enemy.burstShotIndex;
    enemy.burstShotIndex += 1;

    // 1発目は直撃コース寄り、2・3発目は移動ベクトル先読みを増やして単調な横歩きだけでは当たりやすくする
    const leadSec = shotIdx === 0 ? 0.16 : shotIdx === 1 ? 0.30 : 0.42;
    const predX = playerX + playerVx * leadSec;
    const predY = playerY + 1.05;
    const predZ = playerZ + playerVz * leadSec;

    const sinY = Math.sin(enemy.yaw);
    const cosY = Math.cos(enemy.yaw);
    const rightX = -cosY;
    const rightZ = sinY;
    const side = shotIdx % 2 === 0 ? 0.68 : -0.68;
    const muzzleX = enemy.x + sinY * 0.85 + rightX * side;
    const muzzleY = enemy.y + SENTINEL_PLASMA_MUZZLE_Y;
    const muzzleZ = enemy.z + cosY * 0.85 + rightZ * side;

    let dx = predX - muzzleX;
    let dy = predY - muzzleY;
    let dz = predZ - muzzleZ;
    const len = Math.hypot(dx, dy, dz);
    if (len > 1e-4) {
      dx /= len;
      dy /= len;
      dz /= len;
    } else {
      dx = sinY;
      dy = -0.08;
      dz = cosY;
    }
    enemy.yaw = Math.atan2(dx, dz);

    attackSeq += 1;
    const attackId = `zf_plasma_${activeRunId}_${attackSeq}_${enemy.id}`;
    callbacks?.onEmitEnemyProjectile?.({
      attackId,
      sourceEnemyId: enemy.id,
      sourceKind: enemy.kind,
      x: muzzleX,
      y: muzzleY,
      z: muzzleZ,
      dirX: dx,
      dirY: dy,
      dirZ: dz,
      speedMps: SENTINEL_PLASMA_SPEED_MPS,
      damage: SENTINEL_PLASMA_DAMAGE,
      hitRadiusM: 0.52,
      scale: 1.15,
      heavy: true,
    });
  }

  function emitDroneVisualBolt(
    enemy: EnemyRuntime,
    playerY: number,
  ): void {
    const isSniper = enemy.kind === 'sniper_drone_02';
    const dirX = enemy.chargeDirX;
    const dirZ = enemy.chargeDirZ;
    const muzzleYOffset = isSniper
      ? VR_SNIPER_DRONE_CONSTANTS.HOVER_Y
      : DRONE_HOVER_Y;
    const muzzleX = enemy.x + dirX * 0.55;
    const muzzleY = enemy.y + muzzleYOffset;
    const muzzleZ = enemy.z + dirZ * 0.55;
    const targetY = playerY + 1.02;
    const approxDist = isSniper
      ? Math.max(4.0, Math.hypot(enemy.sniperLaserEndX - muzzleX, enemy.sniperLaserEndZ - muzzleZ))
      : 8.0;
    const rawDy = (targetY - muzzleY) / approxDist;
    const norm = Math.hypot(dirX, rawDy, dirZ) || 1;

    attackSeq += 1;
    callbacks?.onEmitEnemyProjectile?.({
      attackId: enemy.currentAttackId ?? `zf_drone_bolt_${activeRunId}_${attackSeq}`,
      sourceEnemyId: enemy.id,
      sourceKind: enemy.kind,
      x: muzzleX,
      y: muzzleY,
      z: muzzleZ,
      dirX: dirX / norm,
      dirY: rawDy / norm,
      dirZ: dirZ / norm,
      speedMps: isSniper
        ? VR_SNIPER_DRONE_CONSTANTS.SHOT_SPEED_MPS
        : DRONE_BOLT_SPEED_MPS,
      // ライン予告波がダメージ＆反転を担うため、視覚エネルギー弾は二重ダメージ防止で damage = 0
      damage: 0,
      hitRadiusM: isSniper ? 0.30 : 0.35,
      scale: isSniper ? 1.15 : 0.85,
      heavy: isSniper,
    });
  }

  function updateSniperLaserGeometry(
    enemy: EnemyRuntime,
    playerX: number,
    playerY: number,
    playerZ: number,
    allowTrack: boolean,
  ): void {
    const startY = enemy.y + VR_SNIPER_DRONE_CONSTANTS.HOVER_Y;
    if (allowTrack) {
      const dx = playerX - enemy.x;
      const dz = playerZ - enemy.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 0.001) {
        enemy.chargeDirX = dx / dist;
        enemy.chargeDirZ = dz / dist;
        enemy.yaw = Math.atan2(enemy.chargeDirX, enemy.chargeDirZ);
      }
    }
    const targetDist = allowTrack
      ? Math.min(
          VR_SNIPER_DRONE_CONSTANTS.MAX_RANGE_M,
          Math.max(1.0, Math.hypot(playerX - enemy.x, playerZ - enemy.z)),
        )
      : VR_SNIPER_DRONE_CONSTANTS.MAX_RANGE_M;
    const targetX = enemy.x + enemy.chargeDirX * targetDist;
    const targetY = playerY + 1.05;
    const targetZ = enemy.z + enemy.chargeDirZ * targetDist;

    const evalRes = evaluateSniperLaserLine({
      originX: enemy.x,
      originY: startY,
      originZ: enemy.z,
      targetX,
      targetY,
      targetZ,
      monoliths: activeArenaDef.monoliths,
      paddingM: 0.08,
    });

    enemy.sniperLaserActive = true;
    enemy.sniperLaserBlockedByMonolith = evalRes.blockedByMonolith;
    enemy.sniperLaserEndX = evalRes.endX;
    enemy.sniperLaserEndY = evalRes.endY;
    enemy.sniperLaserEndZ = evalRes.endZ;
    enemy.sniperLaserNormalX = evalRes.normalX;
    enemy.sniperLaserNormalZ = evalRes.normalZ;

    if (enemy.currentAttackId) {
      const telegraphLen = evalRes.blockedByMonolith
        ? Math.max(0.25, evalRes.distanceM)
        : VR_SNIPER_DRONE_CONSTANTS.MAX_RANGE_M;
      callbacks?.onUpdateTelegraphLine?.(
        enemy.currentAttackId,
        enemy.x,
        enemy.z,
        enemy.chargeDirX,
        enemy.chargeDirZ,
        telegraphLen,
      );
    }
  }

  function beginTelegraphCharge(
    enemy: EnemyRuntime,
    missionTimeSec: number,
    playerX: number,
    playerZ: number,
    playerVx = 0,
    playerVz = 0,
    playerY: number = VR_STAGE_CONFIG.floorY,
  ): void {
    enemy.state = 'telegraph_charge';
    enemy.stateTimer = 0;

    attackSeq += 1;
    const attackId = `zf_atk_${activeRunId}_${attackSeq}_${enemy.id}`;
    enemy.currentAttackId = attackId;

    let shape: 'ring' | 'line' = 'ring';
    let strength: 'normal' | 'heavy' = 'normal';
    let radiusM = HOLOGRAM_TELEGRAPH_RADIUS_M;
    let lengthM = 0;
    let chargeSec = HOLOGRAM_TELEGRAPH_CHARGE_SEC;
    let damage = HOLOGRAM_TELEGRAPH_DAMAGE;
    let dirX = 0;
    let dirZ = 1;
    let heavy = false;

    if (enemy.kind === 'sniper_drone_02') {
      shape = 'line';
      strength = 'heavy';
      heavy = true;
      radiusM = VR_SNIPER_DRONE_CONSTANTS.LASER_HALF_WIDTH_M;
      chargeSec = VR_SNIPER_DRONE_CONSTANTS.TELEGRAPH_CHARGE_SEC;
      damage = VR_SNIPER_DRONE_CONSTANTS.SHOT_DAMAGE;
      const dx = playerX - enemy.x;
      const dz = playerZ - enemy.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 0.001) {
        dirX = dx / dist;
        dirZ = dz / dist;
      } else {
        dirX = Math.sin(enemy.yaw);
        dirZ = Math.cos(enemy.yaw);
      }
      enemy.yaw = Math.atan2(dirX, dirZ);
      enemy.chargeDirX = dirX;
      enemy.chargeDirZ = dirZ;
      enemy.sniperAimCallbackFired = false;
      updateSniperLaserGeometry(enemy, playerX, playerY, playerZ, true);
      lengthM = enemy.sniperLaserBlockedByMonolith
        ? Math.max(
            0.25,
            Math.hypot(
              enemy.sniperLaserEndX - enemy.x,
              enemy.sniperLaserEndZ - enemy.z,
            ),
          )
        : VR_SNIPER_DRONE_CONSTANTS.MAX_RANGE_M;
    } else if (enemy.kind === 'sec_drone_01') {
      shape = 'line';
      strength = 'normal';
      radiusM = DRONE_TELEGRAPH_HALF_WIDTH_M;
      lengthM = DRONE_TELEGRAPH_LENGTH_M;
      chargeSec = DRONE_TELEGRAPH_CHARGE_SEC;
      damage = DRONE_TELEGRAPH_DAMAGE;
      // プレイヤーの移動ベクトルを軽く先読みしてレーザー照準線を引く（単調横歩きで避けにくくする）
      const leadX = playerX + playerVx * 0.24;
      const leadZ = playerZ + playerVz * 0.24;
      const dx = leadX - enemy.x;
      const dz = leadZ - enemy.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 0.001) {
        dirX = dx / dist;
        dirZ = dz / dist;
      } else {
        dirX = Math.sin(enemy.yaw);
        dirZ = Math.cos(enemy.yaw);
      }
      enemy.yaw = Math.atan2(dirX, dirZ);
      enemy.chargeDirX = dirX;
      enemy.chargeDirZ = dirZ;
    } else if (enemy.kind === 'sentinel_02') {
      enemy.sentinelAttackMode = 'shockwave_ring';
      enemy.sentinelLastAttackMode = 'shockwave_ring';
      shape = 'ring';
      strength = 'heavy';
      heavy = true;
      radiusM = SENTINEL_TELEGRAPH_RADIUS_M;
      lengthM = 0;
      chargeSec = SENTINEL_TELEGRAPH_CHARGE_SEC;
      damage = SENTINEL_TELEGRAPH_DAMAGE;
      const dx = playerX - enemy.x;
      const dz = playerZ - enemy.z;
      if (dx * dx + dz * dz > 0.0001) {
        enemy.yaw = Math.atan2(dx, dz);
      }
    }

    enemy.stateDuration = chargeSec;
    enemy.chargeSpawnMissionTimeSec = missionTimeSec;
    enemy.chargeImpactMissionTimeSec = missionTimeSec + chargeSec;

    syncEnemySnapshotInPlace(enemy);
    const snapCopy = cloneSnapshot(enemy);
    if (enemy.kind === 'sniper_drone_02') {
      enemy.sniperAimCallbackFired = true;
      callbacks?.onSniperAimStart?.(snapCopy);
    } else {
      callbacks?.onEnemyChargeStart?.(snapCopy, heavy);
    }

    const waveSpec: VrTelegraphWaveSpec = {
      attackId,
      sourceEnemyId: enemy.id,
      sourceKind: enemy.kind,
      shape,
      strength,
      originX: enemy.x,
      originY: VR_STAGE_CONFIG.floorY,
      originZ: enemy.z,
      dirX,
      dirZ,
      radiusM,
      lengthM,
      spawnMissionTimeSec: missionTimeSec,
      impactMissionTimeSec: missionTimeSec + chargeSec,
      damage,
    };
    callbacks?.onEmitTelegraph?.(waveSpec);
  }

  // =========================================================================
  // 移動クランプ＆敵同士ソフト分離（ゼロアロケーション）
  // =========================================================================

  function clampEnemyPositionInArena(enemy: EnemyRuntime): void {
    // 敵同士の重なり回避
    for (let j = 0; j < enemies.length; j += 1) {
      const other = enemies[j];
      if (other === enemy || !other.alive || other.state === 'defeated') {
        continue;
      }
      const dx = enemy.x - other.x;
      const dz = enemy.z - other.z;
      const dSq = dx * dx + dz * dz;
      const minSep = ENEMY_SEPARATION_RADIUS_M;
      if (dSq > 0.0001 && dSq < minSep * minSep) {
        const d = Math.sqrt(dSq);
        const push = (minSep - d) * 0.35;
        enemy.x += (dx / d) * push;
        enemy.z += (dz / d) * push;
      }
    }

    if (activeArenaDef.shape === 'rect') {
      const clamped = clampPositionToStageArena(
        enemy.x,
        enemy.z,
        Math.max(0.85, enemy.hitRadiusM + 0.25),
        activeArenaDef,
        { isEnemy: true },
      );
      enemy.x = clamped.x;
      enemy.z = clamped.z;
      return;
    }

    // 中央端末台座 (0, 0) とのクリアランス確保（第1章ラボ既存挙動維持）
    const rSq = enemy.x * enemy.x + enemy.z * enemy.z;
    if (rSq < ARENA_MIN_CENTER_RADIUS_M * ARENA_MIN_CENTER_RADIUS_M) {
      const r = Math.sqrt(rSq);
      if (r > 0.001) {
        const s = ARENA_MIN_CENTER_RADIUS_M / r;
        enemy.x *= s;
        enemy.z *= s;
      } else {
        enemy.x = 0;
        enemy.z = -ARENA_MIN_CENTER_RADIUS_M;
      }
    } else if (rSq > ARENA_MAX_RADIUS_M * ARENA_MAX_RADIUS_M) {
      const r = Math.sqrt(rSq);
      const s = ARENA_MAX_RADIUS_M / r;
      enemy.x *= s;
      enemy.z *= s;
    }
  }

  // =========================================================================
  // ダメージ適用（内部共通・ウェーブ遷移抑止フラグ対応）
  // =========================================================================

  function triggerBossAtlasBreak(enemy: EnemyRuntime): void {
    enemy.state = 'stunned';
    enemy.stateTimer = 0;
    enemy.stateDuration = VR_BOSS_ATLAS_CONSTANTS.BREAK_DURATION_SEC;
    enemy.stunRemainingSec = VR_BOSS_ATLAS_CONSTANTS.BREAK_DURATION_SEC;
    enemy.isArmored = false;
    enemy.currentAttackId = null;
    enemy.bossMissileBurstRemaining = 0;
    enemy.bossLaserSweepSoundPlayed = false;
    bossLaserStateCache.active = false;
    enemy.hitFlashTimer = 0.28;
    enemy.hitShakeTimer = 0.34;
    if (enemy.bossAnim) {
      transitionBossAtlasAnim(enemy.bossAnim, 'break', 0.14, true);
    }
    syncEnemySnapshotInPlace(enemy);
    callbacks?.onBossArmorBreak?.(cloneSnapshot(enemy));
  }

  function applyDamageInternal(
    enemy: EnemyRuntime,
    damage: number,
    stunSec: number,
    deferWaveEval: boolean,
    armorDamage = 0,
  ): VrEnemyDamageResult {
    if (!enemy.alive || enemy.state === 'defeated') {
      return { hit: false, defeated: false, armored: false, enemy: null };
    }

    // ATLAS-01 ボス専用ダメージ＆装甲ブレイク処理（純粋ロジック完全同期）
    if (enemy.kind === 'boss_atlas_01' && enemy.bossLogic !== null) {
      const wasBroken = enemy.bossLogic.isBroken;
      const effArmorDmg =
        armorDamage > 0
          ? armorDamage
          : damage > 0
            ? Math.max(1, Math.round(damage * 0.16))
            : 0;
      const dmgRes = applyBossAtlasDamage(enemy.bossLogic, {
        rawHpDamage: damage,
        armorDamage: effArmorDmg,
      });
      enemy.bossLogic = dmgRes.nextState;
      enemy.hp = dmgRes.nextState.hp;
      enemy.isArmored = !dmgRes.nextState.isBroken;
      enemy.hitFlashTimer = 0.16;
      enemy.hitShakeTimer = Math.max(enemy.hitShakeTimer, dmgRes.breakTriggered ? 0.34 : 0.14);

      if (dmgRes.defeatedNow) {
        enemy.hp = 0;
        enemy.alive = false;
        enemy.state = 'defeated';
        enemy.isArmored = false;
        enemy.stunRemainingSec = 0;
        enemy.flinchRemainingSec = 0;
        enemy.defeatAnimTimer = 0;
        enemy.currentAttackId = null;
        enemy.bossMissileBurstRemaining = 0;
        bossLaserStateCache.active = false;
        if (enemy.bossAnim) {
          transitionBossAtlasAnim(enemy.bossAnim, 'defeat', 0.12, true);
        }
        syncEnemySnapshotInPlace(enemy);
        const defeatedSnap = cloneSnapshot(enemy);
        rebuildActiveEnemiesCache();
        callbacks?.onBossDefeatStart?.(defeatedSnap);
        callbacks?.onEnemyDefeated?.(defeatedSnap);
        if (!deferWaveEval) {
          evaluateWaveProgression();
        }
        return {
          hit: true,
          defeated: true,
          armored: !wasBroken,
          breakTriggered: false,
          enemy: defeatedSnap,
        };
      }

      if (dmgRes.phase2JustEntered) {
        syncEnemySnapshotInPlace(enemy);
        callbacks?.onBossPhase2?.(cloneSnapshot(enemy));
      }

      if (dmgRes.breakTriggered) {
        triggerBossAtlasBreak(enemy);
      }

      syncEnemySnapshotInPlace(enemy);
      return {
        hit: true,
        defeated: false,
        armored: !wasBroken,
        breakTriggered: dmgRes.breakTriggered,
        enemy: cloneSnapshot(enemy),
      };
    }

    const wasArmored = enemy.isArmored;
    let dmgMult = 1.0;
    if (enemy.kind === 'sentinel_02') {
      dmgMult = wasArmored
        ? SENTINEL_ARMOR_DAMAGE_MULT
        : SENTINEL_VULNERABLE_DAMAGE_MULT;
    }
    if (enemy.flinchRemainingSec > 0) {
      dmgMult *=
        enemy.kind === 'sniper_drone_02'
          ? VR_SNIPER_DRONE_CONSTANTS.REVERSAL_DAMAGE_MULT
          : VR_COMBAT_CONSTANTS.REVERSAL_ENEMY_FLINCH_DAMAGE_MULT;
    } else if (enemy.kind === 'sniper_drone_02' && enemy.state === 'stunned') {
      dmgMult *= VR_SNIPER_DRONE_CONSTANTS.REVERSAL_DAMAGE_MULT;
    }
    if (externalDamageMultiplier < 0.999) {
      dmgMult *= externalDamageMultiplier;
    }

    const effectiveDamage = Math.max(0, damage * dmgMult);
    enemy.hp = Math.max(0, enemy.hp - effectiveDamage);
    enemy.hitFlashTimer = 0.14;
    enemy.hitShakeTimer = 0.16;

    if (enemy.hp <= 0) {
      enemy.hp = 0;
      enemy.alive = false;
      enemy.state = 'defeated';
      enemy.isArmored = false;
      enemy.stunRemainingSec = 0;
      enemy.flinchRemainingSec = 0;
      enemy.defeatAnimTimer = 0;
      enemy.currentAttackId = null;
      enemy.sniperLaserActive = false;
      enemy.burstRemaining = 0;
      if (enemy.sentinelAnim) {
        enemy.sentinelAnim.mixer.stopAllAction();
        enemy.sentinelAnim.currentKey = null;
        enemy.sentinelAnim.hitReactRemainingSec = 0;
      }

      syncEnemySnapshotInPlace(enemy);
      const defeatedSnap = cloneSnapshot(enemy);
      rebuildActiveEnemiesCache();
      callbacks?.onEnemyDefeated?.(defeatedSnap);

      if (!deferWaveEval) {
        evaluateWaveProgression();
      }

      return {
        hit: true,
        defeated: true,
        armored: wasArmored,
        enemy: defeatedSnap,
      };
    }

    if (stunSec > 0) {
      enemy.stunRemainingSec = Math.max(enemy.stunRemainingSec, stunSec);
      enemy.state = 'stunned';
      enemy.stateTimer = 0;
      enemy.stateDuration = enemy.stunRemainingSec;
      enemy.isArmored = false;
      enemy.currentAttackId = null;
      enemy.sniperLaserActive = false;
      enemy.burstRemaining = 0;
    }

    // リグ付き SENTINEL-02 の被弾怯み（Hit）トリガー（攻撃モーション中は上書きせず、短クールダウンで連射時の頭出しループを防止）
    if (enemy.sentinelAnim && enemy.sentinelAnim.actions.hit) {
      const canFlinch =
        stunSec > 0 ||
        (enemy.sentinelAnim.hitReactCooldownSec <= 0 &&
          enemy.state !== 'telegraph_charge' &&
          enemy.state !== 'attack_release');
      if (canFlinch) {
        enemy.sentinelAnim.hitReactRemainingSec = 0.34;
        enemy.sentinelAnim.hitReactCooldownSec = 0.68;
        transitionSentinelAnim(enemy.sentinelAnim, 'hit', 0.14, true);
      }
    }

    syncEnemySnapshotInPlace(enemy);
    return {
      hit: true,
      defeated: false,
      armored: wasArmored,
      enemy: cloneSnapshot(enemy),
    };
  }

  // =========================================================================
  // リグ付き SENTINEL-02 AnimationMixer 更新＆足音位相同期（0.0=左足 / 0.5=右足）
  // =========================================================================

  function updateSentinelRiggedAnimation(
    enemy: EnemyRuntime,
    dt: number,
    distToPlayer: number,
  ): void {
    const anim = enemy.sentinelAnim;
    if (!anim) return;

    if (anim.hitReactCooldownSec > 0) {
      anim.hitReactCooldownSec = Math.max(0, anim.hitReactCooldownSec - dt);
    }
    if (anim.hitReactRemainingSec > 0) {
      anim.hitReactRemainingSec = Math.max(0, anim.hitReactRemainingSec - dt);
    }

    const horizSpeed = Math.hypot(enemy.vx, enemy.vz);

    // 状態機械から目標クリップを決定し 0.14〜0.22s で滑らかに crossFadeTo
    let desiredKey: SentinelAnimClipKey = 'idle';
    let fadeSec = 0.18;
    let desiredTimeScale = 1.0;

    if (anim.hitReactRemainingSec > 0 && anim.actions.hit) {
      desiredKey = 'hit';
      fadeSec = 0.14;
      desiredTimeScale = 1.15;
    } else if (
      enemy.state === 'telegraph_charge' ||
      enemy.state === 'attack_release'
    ) {
      if (enemy.sentinelAttackMode === 'plasma_burst') {
        desiredKey = 'attack_shoot';
        fadeSec = 0.14;
        desiredTimeScale = 0.78;
      } else {
        desiredKey = 'attack_shockwave';
        fadeSec = 0.15;
        desiredTimeScale = 1.16;
      }
    } else if (enemy.state === 'patrol' && horizSpeed > 0.35) {
      desiredKey = 'walk';
      fadeSec = 0.18;
      // 移動速度に比例して歩行再生速度を滑らかに調整（足滑りを排除）
      desiredTimeScale = Math.max(0.72, Math.min(1.95, 0.68 + horizSpeed * 0.24));
    } else {
      desiredKey = 'idle';
      fadeSec = 0.20;
      desiredTimeScale = enemy.state === 'stunned' ? 0.55 : 1.0;
    }

    if (anim.currentKey !== desiredKey) {
      transitionSentinelAnim(anim, desiredKey, fadeSec, false);
    }

    const activeAction =
      anim.currentKey !== null ? anim.actions[anim.currentKey] : undefined;
    if (activeAction) {
      activeAction.setEffectiveTimeScale(desiredTimeScale);
    }

    anim.mixer.update(dt);

    // Walk クリップの正規化位相が 0.0（左足接地）と 0.5（右足接地）を跨いだ瞬間に足音＆接地ダストを発火
    if (anim.currentKey === 'walk' && horizSpeed > 0.35) {
      const walkAction = anim.actions.walk;
      if (walkAction && anim.walkDurationSec > 0.05) {
        const dur = anim.walkDurationSec;
        const wrappedTime = ((walkAction.time % dur) + dur) % dur;
        const nextPhase01 = wrappedTime / dur;
        const prevPhase01 = anim.prevWalkPhase01;

        let struckFootSide = 0; // +1 = 左足 (+X), -1 = 右足 (-X)
        if (nextPhase01 < prevPhase01) {
          // 0.0 を跨いだ瞬間（左足接地）
          struckFootSide = 1;
        } else if (prevPhase01 < 0.5 && nextPhase01 >= 0.5) {
          // 0.5 を跨いだ瞬間（右足接地）
          struckFootSide = -1;
        }

        anim.prevWalkPhase01 = nextPhase01;

        if (struckFootSide !== 0) {
          const footOffsetX = struckFootSide * 0.69;
          const cosY = Math.cos(enemy.yaw);
          const sinY = Math.sin(enemy.yaw);
          const footX = enemy.x + footOffsetX * cosY;
          const footZ = enemy.z - footOffsetX * sinY;
          syncEnemySnapshotInPlace(enemy);
          callbacks?.onSentinelFootstep?.(
            cloneSnapshot(enemy),
            distToPlayer,
            footX,
            footZ,
          );
        }
      }
    }
  }

  // =========================================================================
  // ATLAS-01 17ボーン・7クリップ同期 ＆ 3大攻撃 AI（熱線・四脚プレス・ミサイル斉射）
  // =========================================================================

  function updateBossAtlasRiggedAnimation(
    enemy: EnemyRuntime,
    dt: number,
    distToPlayer: number,
  ): void {
    const anim = enemy.bossAnim;
    if (!anim) return;

    const horizSpeed = Math.hypot(enemy.vx, enemy.vz);
    const isPhase2 = enemy.bossLogic?.phase === 2;

    let desiredKey: BossAtlasAnimClipKey = 'idle';
    let fadeSec = 0.2;
    let desiredTimeScale = 1.0;

    if (!enemy.alive || enemy.state === 'defeated') {
      desiredKey = 'defeat';
      fadeSec = 0.12;
      desiredTimeScale = 1.0;
    } else if (enemy.state === 'stunned' || enemy.bossLogic?.isBroken) {
      desiredKey = 'break';
      fadeSec = 0.14;
      desiredTimeScale = 1.0;
    } else if (
      enemy.state === 'telegraph_charge' ||
      enemy.state === 'attack_release'
    ) {
      if (enemy.bossAttackKind === 'laser_sweep') {
        desiredKey = 'attack_laser';
        fadeSec = 0.14;
        if (enemy.state === 'telegraph_charge') {
          // 予兆終了時点でちょうど正規化位相 0.30 に到達するよう再生速度を同期
          desiredTimeScale = Math.max(
            0.35,
            Math.min(
              2.5,
              (anim.laserDurationSec * VR_BOSS_ATLAS_CONSTANTS.LASER_SWEEP_START_NORM) /
                Math.max(0.2, enemy.stateDuration),
            ),
          );
        } else {
          // 薙ぎ払い区間 0.30〜0.78 を attack_release 時間に合わせて滑らかに掃射
          const sweepSpan =
            VR_BOSS_ATLAS_CONSTANTS.LASER_SWEEP_END_NORM -
            VR_BOSS_ATLAS_CONSTANTS.LASER_SWEEP_START_NORM;
          desiredTimeScale = Math.max(
            0.55,
            Math.min(
              2.2,
              (anim.laserDurationSec * sweepSpan) /
                Math.max(0.25, enemy.stateDuration),
            ),
          );
        }
      } else if (enemy.bossAttackKind === 'quad_slam') {
        desiredKey = 'attack_slam';
        fadeSec = 0.14;
        desiredTimeScale = isPhase2 ? 1.22 : 1.0;
      } else {
        desiredKey = 'attack_missile';
        fadeSec = 0.14;
        desiredTimeScale = isPhase2 ? 1.18 : 1.0;
      }
    } else if (enemy.state === 'patrol' && horizSpeed > 0.35) {
      desiredKey = 'walk';
      fadeSec = 0.22;
      desiredTimeScale = Math.max(0.75, Math.min(1.65, 0.72 + horizSpeed * 0.22));
    } else {
      desiredKey = 'idle';
      fadeSec = 0.22;
      desiredTimeScale = isPhase2 ? 1.15 : 1.0;
    }

    if (anim.currentKey !== desiredKey) {
      transitionBossAtlasAnim(anim, desiredKey, fadeSec, false);
    }

    const activeAction =
      anim.currentKey !== null ? anim.actions[anim.currentKey] : undefined;
    if (activeAction) {
      activeAction.setEffectiveTimeScale(desiredTimeScale);
    }

    anim.mixer.update(dt);

    // 四脚 Walk クリップの正規化位相 0.0 / 0.5 に同期して重低音ステップ音＆足元ダストを発火
    if (
      enemy.alive &&
      enemy.state !== 'defeated' &&
      anim.currentKey === 'walk' &&
      horizSpeed > 0.35
    ) {
      const walkAction = anim.actions.walk;
      if (walkAction && anim.walkDurationSec > 0.05) {
        const dur = anim.walkDurationSec;
        const wrappedTime = ((walkAction.time % dur) + dur) % dur;
        const nextPhase01 = wrappedTime / dur;
        const prevPhase01 = anim.prevWalkPhase01;

        let struckSide = 0;
        if (nextPhase01 < prevPhase01) {
          struckSide = 1;
        } else if (prevPhase01 < 0.5 && nextPhase01 >= 0.5) {
          struckSide = -1;
        }
        anim.prevWalkPhase01 = nextPhase01;

        if (struckSide !== 0) {
          const cosY = Math.cos(enemy.yaw);
          const sinY = Math.sin(enemy.yaw);
          const footOffsetX = struckSide * 1.85;
          const footOffsetZ = struckSide * 1.15;
          const footX = enemy.x + footOffsetX * cosY + footOffsetZ * sinY;
          const footZ = enemy.z - footOffsetX * sinY + footOffsetZ * cosY;
          syncEnemySnapshotInPlace(enemy);
          callbacks?.onSentinelFootstep?.(
            cloneSnapshot(enemy),
            Math.max(1.5, distToPlayer * 0.75),
            footX,
            footZ,
          );
        }
      }
    }
  }

  function launchBossAtlasMissile(
    enemy: EnemyRuntime,
    missionTimeSec: number,
    playerX: number,
    playerZ: number,
    playerVx: number,
    playerVz: number,
  ): void {
    const shotIdx = enemy.bossMissileFiredCount;
    enemy.bossMissileFiredCount += 1;

    // 背部 Weapon_Pod の実ワールド座標から射出（未読込フォールバック時は背面推定座標）
    let startX = enemy.x - Math.sin(enemy.yaw) * 0.55;
    let startY = enemy.y + 3.35;
    let startZ = enemy.z - Math.cos(enemy.yaw) * 0.55;
    if (enemy.bossAnim?.weaponPodNode) {
      enemy.rootGroup.updateMatrixWorld(true);
      enemy.bossAnim.weaponPodNode.getWorldPosition(SCRATCH_VEC_A);
      startX = SCRATCH_VEC_A.x;
      startY = Math.max(enemy.y + 1.8, SCRATCH_VEC_A.y + 0.35);
      startZ = SCRATCH_VEC_A.z;
    }

    // 時間差着弾で連続反転チャンスを作るため、プレイヤー予測位置の周囲に軽いばらつきを配置
    const leadSec = 0.25 + shotIdx * 0.12;
    const spreadAngle = shotIdx * 1.95 + enemy.bossAttackIndex * 0.85;
    const spreadR = shotIdx === 0 ? 0.45 : 1.75 + (shotIdx % 2) * 1.1;
    let targetX = playerX + playerVx * leadSec + Math.cos(spreadAngle) * spreadR;
    let targetZ = playerZ + playerVz * leadSec + Math.sin(spreadAngle) * spreadR;
    if (activeArenaDef.shape === 'rect') {
      const clamped = clampPositionToStageArena(
        targetX,
        targetZ,
        1.6,
        activeArenaDef,
      );
      targetX = clamped.x;
      targetZ = clamped.z;
    } else {
      const tRad = Math.hypot(targetX, targetZ);
      const maxTargetR = ARENA_MAX_RADIUS_M - 1.2;
      if (tRad > maxTargetR && tRad > 0.001) {
        const s = maxTargetR / tRad;
        targetX *= s;
        targetZ *= s;
      }
    }

    attackSeq += 1;
    const attackId = `zf_boss_msl_${activeRunId}_${attackSeq}_${enemy.id}`;
    const impactDelaySec = VR_BOSS_ATLAS_CONSTANTS.MISSILE_IMPACT_DELAY_SEC;

    const waveSpec: VrTelegraphWaveSpec = {
      attackId,
      sourceEnemyId: enemy.id,
      sourceKind: enemy.kind,
      shape: 'ring',
      strength: 'normal',
      originX: targetX,
      originY: VR_STAGE_CONFIG.floorY,
      originZ: targetZ,
      dirX: 0,
      dirZ: 1,
      radiusM: VR_BOSS_ATLAS_CONSTANTS.MISSILE_RING_RADIUS_M,
      lengthM: 0,
      spawnMissionTimeSec: missionTimeSec,
      impactMissionTimeSec: missionTimeSec + impactDelaySec,
      damage: Math.round(
        VR_BOSS_ATLAS_CONSTANTS.MISSILE_DAMAGE * enemy.bossProfile.damageScale,
      ),
    };
    callbacks?.onEmitTelegraph?.(waveSpec);
    callbacks?.onBossMissileLaunch?.({
      attackId,
      sourceEnemyId: enemy.id,
      startX,
      startY,
      startZ,
      targetX,
      targetZ,
      impactDelaySec,
    });
  }

  function updateBossAtlasLaserBeamCache(enemy: EnemyRuntime): void {
    if (
      !enemy.alive ||
      enemy.state !== 'attack_release' ||
      enemy.bossAttackKind !== 'laser_sweep'
    ) {
      bossLaserStateCache.active = false;
      return;
    }

    // Attack_Laser の正規化位相（0.30〜0.78）を算出（リグ実クリップ優先、未読込時はタイマーから算出）
    let normTime01 =
      VR_BOSS_ATLAS_CONSTANTS.LASER_SWEEP_START_NORM +
      clamp01(enemy.stateTimer / Math.max(0.01, enemy.stateDuration)) *
        (VR_BOSS_ATLAS_CONSTANTS.LASER_SWEEP_END_NORM -
          VR_BOSS_ATLAS_CONSTANTS.LASER_SWEEP_START_NORM);
    const laserAction = enemy.bossAnim?.actions.attack_laser;
    if (laserAction && enemy.bossAnim && enemy.bossAnim.laserDurationSec > 0.05) {
      const clipNorm = clamp01(laserAction.time / enemy.bossAnim.laserDurationSec);
      if (
        clipNorm >= VR_BOSS_ATLAS_CONSTANTS.LASER_SWEEP_START_NORM - 0.06 &&
        clipNorm <= VR_BOSS_ATLAS_CONSTANTS.LASER_SWEEP_END_NORM + 0.06
      ) {
        normTime01 = clipNorm;
      }
    }

    const sweep = computeBossAtlasLaserSweepState(
      normTime01,
      enemy.bossLaserCenterYaw,
      VR_BOSS_ATLAS_CONSTANTS.LASER_HALF_ANGLE_RAD,
    );
    if (!sweep.beamActive) {
      bossLaserStateCache.active = false;
      return;
    }

    let startX = enemy.x + Math.sin(enemy.yaw) * 0.9;
    let startY = enemy.y + 3.45;
    let startZ = enemy.z + Math.cos(enemy.yaw) * 0.9;
    let beamYaw = sweep.beamYawRad;

    if (enemy.bossAnim?.headTurretNode) {
      enemy.rootGroup.updateMatrixWorld(true);
      enemy.bossAnim.headTurretNode.getWorldPosition(SCRATCH_VEC_A);
      enemy.bossAnim.headTurretNode.getWorldQuaternion(SCRATCH_QUAT);
      SCRATCH_VEC_B.set(0, 0, 1).applyQuaternion(SCRATCH_QUAT);
      startX = SCRATCH_VEC_A.x + SCRATCH_VEC_B.x * 0.65;
      startY = Math.max(enemy.y + 1.8, SCRATCH_VEC_A.y + 0.12);
      startZ = SCRATCH_VEC_A.z + SCRATCH_VEC_B.z * 0.65;
      // Head_Turret の実向きと左→右掃射角を滑らかに同期（モデル差があっても必ず予告扇内を掃射）
      const turretYaw = Math.atan2(SCRATCH_VEC_B.x, SCRATCH_VEC_B.z);
      const diff = wrapAngleRad(turretYaw - sweep.beamYawRad);
      beamYaw =
        Math.abs(diff) <= 0.35
          ? sweep.beamYawRad + diff * 0.35
          : sweep.beamYawRad;
    }

    const rangeM = VR_BOSS_ATLAS_CONSTANTS.LASER_RANGE_M;
    bossLaserStateCache.active = true;
    bossLaserStateCache.startX = startX;
    bossLaserStateCache.startY = startY;
    bossLaserStateCache.startZ = startZ;
    bossLaserStateCache.endX = startX + Math.sin(beamYaw) * rangeM;
    bossLaserStateCache.endY = VR_STAGE_CONFIG.floorY + 0.05;
    bossLaserStateCache.endZ = startZ + Math.cos(beamYaw) * rangeM;
    bossLaserStateCache.impactOnFloor = true;
  }

  function updateBossAtlasAi(
    enemy: EnemyRuntime,
    dt: number,
    missionTimeSec: number,
    playerX: number,
    playerZ: number,
    playerVx: number,
    playerVz: number,
  ): void {
    const toPlayerX = playerX - enemy.x;
    const toPlayerZ = playerZ - enemy.z;
    const distToPlayer = Math.hypot(toPlayerX, toPlayerZ);
    const yawToPlayer =
      distToPlayer > 0.001 ? Math.atan2(toPlayerX, toPlayerZ) : enemy.yaw;

    // 撃破崩れ落ちアニメーション継続再生
    if (!enemy.alive || enemy.state === 'defeated') {
      enemy.defeatAnimTimer += dt;
      bossLaserStateCache.active = false;
      updateBossAtlasRiggedAnimation(enemy, dt, distToPlayer);
      evaluateWaveProgression();
      return;
    }

    if (enemy.bossLogic === null) {
      enemy.bossLogic = createInitialBossAtlasState(
        enemy.bossProfile.maxHp,
        enemy.bossProfile.maxArmor,
      );
    }

    const tempoScale = enemy.bossProfile.tempoScale;
    const damageScale = enemy.bossProfile.damageScale;

    // スポーン出現（3秒帯演出中は威圧アイドル待機）
    if (enemy.state === 'spawn') {
      enemy.stateTimer += dt;
      enemy.yaw = stepYawToward(enemy.yaw, yawToPlayer, dt * 3.0 * tempoScale);
      if (enemy.stateTimer >= enemy.stateDuration) {
        enemy.state = 'patrol';
        enemy.stateTimer = 0;
        enemy.stateDuration = Math.max(1.2, enemy.initialAttackDelaySec / tempoScale);
        enemy.isArmored = true;
      }
      updateBossAtlasRiggedAnimation(enemy, dt, distToPlayer);
      return;
    }

    // BREAK! 5.0 秒間ダウン＆装甲復帰（純粋ロジック stepBossAtlasState 同期）
    if (enemy.state === 'stunned' || enemy.bossLogic.isBroken) {
      bossLaserStateCache.active = false;
      enemy.vx *= Math.max(0, 1 - dt * 10);
      enemy.vz *= Math.max(0, 1 - dt * 10);
      const stepRes = stepBossAtlasState(enemy.bossLogic, dt);
      enemy.bossLogic = stepRes.nextState;
      enemy.stunRemainingSec = stepRes.nextState.breakRemainingSec;
      enemy.isArmored = !stepRes.nextState.isBroken;

      if (stepRes.recoveredFromBreak || !stepRes.nextState.isBroken) {
        enemy.state = 'patrol';
        enemy.stateTimer = 0;
        enemy.stateDuration = Math.max(
          0.9,
          (enemy.bossLogic.phase === 2 ? 1.15 : 1.65) / tempoScale,
        );
        enemy.isArmored = true;
        enemy.stunRemainingSec = 0;
      }
      updateBossAtlasRiggedAnimation(enemy, dt, distToPlayer);
      return;
    }

    const isPhase2 = enemy.bossLogic.phase === 2;
    enemy.stateTimer += dt;

    if (enemy.state === 'patrol') {
      bossLaserStateCache.active = false;
      enemy.isArmored = true;
      enemy.yaw = stepYawToward(
        enemy.yaw,
        yawToPlayer,
        dt * (isPhase2 ? 3.2 : 2.4) * tempoScale,
      );

      const nx = distToPlayer > 0.001 ? toPlayerX / distToPlayer : 0;
      const nz = distToPlayer > 0.001 ? toPlayerZ / distToPlayer : 1;
      const tx = -nz * enemy.orbitSign;
      const tz = nx * enemy.orbitSign;

      let moveSpeed = 0;
      let strafeSpeed = 0;
      if (distToPlayer > 12.2) {
        moveSpeed = (isPhase2 ? 3.45 : 2.85) * tempoScale;
        strafeSpeed = 0.6 * tempoScale;
      } else if (distToPlayer < 6.8) {
        moveSpeed = -0.6 * tempoScale;
        strafeSpeed = (isPhase2 ? 1.85 : 1.35) * tempoScale;
      } else {
        moveSpeed = (isPhase2 ? 1.35 : 0.95) * tempoScale;
        strafeSpeed = (isPhase2 ? 1.55 : 1.15) * tempoScale;
      }

      const targetVx = nx * moveSpeed + tx * strafeSpeed;
      const targetVz = nz * moveSpeed + tz * strafeSpeed;
      const blend = Math.min(1, dt * 4.0);
      enemy.vx += (targetVx - enemy.vx) * blend;
      enemy.vz += (targetVz - enemy.vz) * blend;
      enemy.x += enemy.vx * dt;
      enemy.z += enemy.vz * dt;
      clampEnemyPositionInArena(enemy);

      if (enemy.stateTimer >= enemy.stateDuration) {
        const selection = selectNextBossAtlasAttack({
          phase: enemy.bossLogic.phase,
          distanceToPlayerM: distToPlayer,
          lastAttack: enemy.bossLogic.lastAttack,
          attackIndex: enemy.bossAttackIndex,
          tempoScale,
        });
        enemy.bossAttackIndex += 1;
        enemy.bossAttackKind = selection.attack;
        enemy.bossNextCooldownSec = selection.cooldownAfterSec;
        enemy.bossLogic = {
          ...enemy.bossLogic,
          lastAttack: selection.attack,
          attackCount: enemy.bossLogic.attackCount + 1,
        };
        enemy.orbitSign = enemy.bossAttackIndex % 2 === 0 ? 1 : -1;

        if (selection.attack === 'laser_sweep') {
          enemy.state = 'telegraph_charge';
          enemy.stateTimer = 0;
          enemy.stateDuration = selection.telegraphChargeSec;
          enemy.chargeSpawnMissionTimeSec = missionTimeSec;
          enemy.chargeImpactMissionTimeSec =
            missionTimeSec + selection.telegraphChargeSec;
          enemy.yaw = yawToPlayer;
          enemy.bossLaserCenterYaw = yawToPlayer;
          enemy.bossLaserSweepSoundPlayed = false;
          enemy.chargeDirX = Math.sin(yawToPlayer);
          enemy.chargeDirZ = Math.cos(yawToPlayer);

          attackSeq += 1;
          const attackId = `zf_boss_laser_${activeRunId}_${attackSeq}_${enemy.id}`;
          enemy.currentAttackId = attackId;
          syncEnemySnapshotInPlace(enemy);
          callbacks?.onEnemyChargeStart?.(cloneSnapshot(enemy), true);
          callbacks?.onEmitTelegraph?.({
            attackId,
            sourceEnemyId: enemy.id,
            sourceKind: enemy.kind,
            shape: 'cone',
            strength: 'heavy',
            originX: enemy.x,
            originY: VR_STAGE_CONFIG.floorY,
            originZ: enemy.z,
            dirX: enemy.chargeDirX,
            dirZ: enemy.chargeDirZ,
            radiusM: VR_BOSS_ATLAS_CONSTANTS.LASER_HALF_ANGLE_RAD,
            lengthM: VR_BOSS_ATLAS_CONSTANTS.LASER_RANGE_M,
            spawnMissionTimeSec: missionTimeSec,
            impactMissionTimeSec: missionTimeSec + selection.telegraphChargeSec,
            damage: Math.round(VR_BOSS_ATLAS_CONSTANTS.LASER_DAMAGE * damageScale),
          });
        } else if (selection.attack === 'quad_slam') {
          enemy.state = 'telegraph_charge';
          enemy.stateTimer = 0;
          enemy.stateDuration = selection.telegraphChargeSec;
          enemy.chargeSpawnMissionTimeSec = missionTimeSec;
          enemy.chargeImpactMissionTimeSec =
            missionTimeSec + selection.telegraphChargeSec;
          enemy.yaw = yawToPlayer;

          attackSeq += 1;
          const attackId = `zf_boss_slam_${activeRunId}_${attackSeq}_${enemy.id}`;
          enemy.currentAttackId = attackId;
          syncEnemySnapshotInPlace(enemy);
          callbacks?.onEnemyChargeStart?.(cloneSnapshot(enemy), true);
          callbacks?.onEmitTelegraph?.({
            attackId,
            sourceEnemyId: enemy.id,
            sourceKind: enemy.kind,
            shape: 'ring',
            strength: 'heavy',
            originX: enemy.x,
            originY: VR_STAGE_CONFIG.floorY,
            originZ: enemy.z,
            dirX: Math.sin(yawToPlayer),
            dirZ: Math.cos(yawToPlayer),
            radiusM: VR_BOSS_ATLAS_CONSTANTS.SLAM_RADIUS_M,
            lengthM: 0,
            spawnMissionTimeSec: missionTimeSec,
            impactMissionTimeSec: missionTimeSec + selection.telegraphChargeSec,
            damage: Math.round(VR_BOSS_ATLAS_CONSTANTS.SLAM_DAMAGE * damageScale),
          });
        } else {
          // ミサイル斉射：背部ポッドから 3 発（P2は 4 発）を時間差発射
          const staggerSec = VR_BOSS_ATLAS_CONSTANTS.MISSILE_STAGGER_SEC / tempoScale;
          enemy.state = 'attack_release';
          enemy.stateTimer = 0;
          enemy.bossMissileBurstRemaining = selection.missileCount;
          enemy.bossMissileFiredCount = 0;
          enemy.bossMissileBurstTimerSec = 0.22 / tempoScale;
          enemy.stateDuration =
            0.22 / tempoScale +
            selection.missileCount * staggerSec +
            0.4 / tempoScale;
          enemy.currentAttackId = null;
          syncEnemySnapshotInPlace(enemy);
          callbacks?.onEnemyChargeStart?.(cloneSnapshot(enemy), false);
        }
      }
    } else if (enemy.state === 'telegraph_charge') {
      enemy.vx *= Math.max(0, 1 - dt * 10);
      enemy.vz *= Math.max(0, 1 - dt * 10);
      if (
        missionTimeSec >= enemy.chargeImpactMissionTimeSec ||
        enemy.stateTimer >= enemy.stateDuration
      ) {
        enemy.state = 'attack_release';
        enemy.stateTimer = 0;
        enemy.currentAttackId = null;

        if (enemy.bossAttackKind === 'laser_sweep') {
          enemy.stateDuration = Math.max(
            0.78,
            (isPhase2 ? 0.92 : 1.08) / tempoScale,
          );
          if (!enemy.bossLaserSweepSoundPlayed) {
            enemy.bossLaserSweepSoundPlayed = true;
            syncEnemySnapshotInPlace(enemy);
            callbacks?.onBossLaserSweepStart?.(cloneSnapshot(enemy));
          }
        } else if (enemy.bossAttackKind === 'quad_slam') {
          enemy.stateDuration = Math.max(0.45, 0.58 / tempoScale);
          syncEnemySnapshotInPlace(enemy);
          callbacks?.onBossSlamImpact?.(
            cloneSnapshot(enemy),
            VR_BOSS_ATLAS_CONSTANTS.SLAM_RADIUS_M,
            distToPlayer,
          );
        }
      }
    } else if (enemy.state === 'attack_release') {
      enemy.vx *= Math.max(0, 1 - dt * 10);
      enemy.vz *= Math.max(0, 1 - dt * 10);

      if (enemy.bossAttackKind === 'missile_barrage') {
        enemy.yaw = stepYawToward(enemy.yaw, yawToPlayer, dt * 3.0 * tempoScale);
        if (enemy.bossMissileBurstRemaining > 0) {
          enemy.bossMissileBurstTimerSec -= dt;
          if (enemy.bossMissileBurstTimerSec <= 0) {
            launchBossAtlasMissile(
              enemy,
              missionTimeSec,
              playerX,
              playerZ,
              playerVx,
              playerVz,
            );
            enemy.bossMissileBurstRemaining -= 1;
            enemy.bossMissileBurstTimerSec =
              VR_BOSS_ATLAS_CONSTANTS.MISSILE_STAGGER_SEC / tempoScale;
          }
        }
      }

      if (
        enemy.stateTimer >= enemy.stateDuration &&
        enemy.bossMissileBurstRemaining <= 0
      ) {
        bossLaserStateCache.active = false;
        enemy.state = 'recovery';
        enemy.stateTimer = 0;
        enemy.stateDuration = Math.max(
          0.35,
          (isPhase2 ? 0.42 : 0.62) / tempoScale,
        );
      }
    } else if (enemy.state === 'recovery') {
      bossLaserStateCache.active = false;
      enemy.yaw = stepYawToward(enemy.yaw, yawToPlayer, dt * 2.2 * tempoScale);
      if (enemy.stateTimer >= enemy.stateDuration) {
        enemy.state = 'patrol';
        enemy.stateTimer = 0;
        enemy.stateDuration = enemy.bossNextCooldownSec;
      }
    }

    updateBossAtlasRiggedAnimation(enemy, dt, distToPlayer);
    updateBossAtlasLaserBeamCache(enemy);
  }

  // =========================================================================
  // AI 状態機械更新（個体種別ごと）
  // =========================================================================

  function updateEnemyAi(
    enemy: EnemyRuntime,
    dt: number,
    missionTimeSec: number,
    playerX: number,
    playerY: number,
    playerZ: number,
    playerVx: number,
    playerVz: number,
  ): void {
    enemy.animPhase += dt;
    if (enemy.hitFlashTimer > 0) {
      enemy.hitFlashTimer = Math.max(0, enemy.hitFlashTimer - dt);
    }
    if (enemy.novaFlashTimer > 0) {
      enemy.novaFlashTimer = Math.max(0, enemy.novaFlashTimer - dt);
    }
    if (enemy.hitShakeTimer > 0) {
      enemy.hitShakeTimer = Math.max(0, enemy.hitShakeTimer - dt);
    }
    if (enemy.flinchRemainingSec > 0) {
      enemy.flinchRemainingSec = Math.max(0, enemy.flinchRemainingSec - dt);
    }
    if (enemy.knockbackTimer > 0) {
      const kbDt = Math.min(dt, enemy.knockbackTimer);
      enemy.knockbackTimer = Math.max(0, enemy.knockbackTimer - dt);
      enemy.x += enemy.knockbackVx * kbDt;
      enemy.z += enemy.knockbackVz * kbDt;
      const damp = Math.exp(-7.5 * kbDt);
      enemy.knockbackVx *= damp;
      enemy.knockbackVz *= damp;
      clampEnemyPositionInArena(enemy);
      if (enemy.knockbackTimer <= 0) {
        enemy.knockbackVx = 0;
        enemy.knockbackVz = 0;
      }
    }

    // ATLAS-01 ボス専用 AI パイプライン
    if (enemy.kind === 'boss_atlas_01') {
      updateBossAtlasAi(
        enemy,
        dt,
        missionTimeSec,
        playerX,
        playerZ,
        playerVx,
        playerVz,
      );
      return;
    }

    // 撃破パワーダウン演出
    if (!enemy.alive || enemy.state === 'defeated') {
      enemy.defeatAnimTimer += dt;
      return;
    }

    // スポーン出現演出
    if (enemy.state === 'spawn') {
      enemy.stateTimer += dt;
      if (enemy.stateTimer >= enemy.stateDuration) {
        const initialDelay = Math.max(0.35, enemy.initialAttackDelaySec);
        enemy.stateTimer = 0;
        if (enemy.kind === 'sentinel_02') {
          enemy.state = 'patrol';
          enemy.stateDuration = initialDelay;
          enemy.isArmored = true;
        } else {
          enemy.state = 'hover';
          enemy.stateDuration = enemy.canTelegraph ? initialDelay : 9999;
          enemy.isArmored = false;
        }
      }
      if (enemy.kind === 'sentinel_02' && enemy.sentinelAnim) {
        const dSpawn = Math.hypot(playerX - enemy.x, playerZ - enemy.z);
        updateSentinelRiggedAnimation(enemy, dt, dSpawn);
      }
      return;
    }

    // スタン硬直
    if (enemy.state === 'stunned') {
      enemy.stunRemainingSec = Math.max(0, enemy.stunRemainingSec - dt);
      enemy.vx *= 0.85;
      enemy.vz *= 0.85;
      if (enemy.stunRemainingSec <= 0) {
        enemy.stateTimer = 0;
        if (enemy.kind === 'sentinel_02') {
          enemy.state = 'patrol';
          enemy.stateDuration = 1.0;
          enemy.isArmored = true;
        } else {
          enemy.state = 'hover';
          enemy.stateDuration = enemy.canTelegraph ? 1.15 : 9999;
          enemy.isArmored = false;
        }
      }
      if (enemy.kind === 'sentinel_02' && enemy.sentinelAnim) {
        const dStun = Math.hypot(playerX - enemy.x, playerZ - enemy.z);
        updateSentinelRiggedAnimation(enemy, dt, dStun);
      }
      return;
    }

    const toPlayerX = playerX - enemy.x;
    const toPlayerZ = playerZ - enemy.z;
    const distToPlayer = Math.hypot(toPlayerX, toPlayerZ);
    const yawToPlayer =
      distToPlayer > 0.001 ? Math.atan2(toPlayerX, toPlayerZ) : enemy.yaw;

    // -----------------------------------------------------------------------
    // 1) ホログラムターゲット AI
    // -----------------------------------------------------------------------
    if (enemy.kind === 'hologram_target') {
      enemy.yaw = stepYawToward(enemy.yaw, yawToPlayer, dt * 3.0);
      enemy.stateTimer += dt;

      if (enemy.state === 'hover') {
        if (enemy.canTelegraph && enemy.stateTimer >= enemy.stateDuration) {
          beginTelegraphCharge(enemy, missionTimeSec, playerX, playerZ);
        }
      } else if (enemy.state === 'telegraph_charge') {
        if (
          missionTimeSec >= enemy.chargeImpactMissionTimeSec ||
          enemy.stateTimer >= enemy.stateDuration
        ) {
          enemy.state = 'attack_release';
          enemy.stateTimer = 0;
          enemy.stateDuration = 0.28;
          enemy.currentAttackId = null;
        }
      } else if (enemy.state === 'attack_release') {
        if (enemy.stateTimer >= enemy.stateDuration) {
          enemy.state = 'recovery';
          enemy.stateTimer = 0;
          enemy.stateDuration = 0.55;
        }
      } else if (enemy.state === 'recovery') {
        if (enemy.stateTimer >= enemy.stateDuration) {
          enemy.state = 'hover';
          enemy.stateTimer = 0;
          enemy.stateDuration = Math.max(
            1.4,
            enemy.telegraphIntervalSec - HOLOGRAM_TELEGRAPH_CHARGE_SEC - 0.83,
          );
        }
      }
      return;
    }

    // -----------------------------------------------------------------------
    // 2) 小型浮遊警備ドローン SEC-DRONE-01 AI（側面高速旋回＋レーザー照準→エネルギー弾）
    // -----------------------------------------------------------------------
    if (enemy.kind === 'sec_drone_01') {
      enemy.stateTimer += dt;

      if (enemy.state === 'hover') {
        enemy.isArmored = false;
        enemy.yaw = stepYawToward(enemy.yaw, yawToPlayer, dt * 6.8);

        // 一定間隔で側面旋回方向を反転し棒立ち・単調軌道を排除
        enemy.orbitFlipTimerSec -= dt;
        if (enemy.orbitFlipTimerSec <= 0) {
          enemy.orbitSign = enemy.orbitSign === 1 ? -1 : 1;
          enemy.orbitFlipTimerSec = 2.4 + (enemy.animPhase % 1.4);
        }

        const nx = distToPlayer > 0.001 ? toPlayerX / distToPlayer : 0;
        const nz = distToPlayer > 0.001 ? toPlayerZ / distToPlayer : 1;
        const tx = -nz * enemy.orbitSign;
        const tz = nx * enemy.orbitSign;

        let radialSpeed = 0;
        if (distToPlayer > 11.2) {
          radialSpeed = 4.6;
        } else if (distToPlayer < 6.4) {
          radialSpeed = -4.0;
        } else {
          radialSpeed = (distToPlayer - 8.6) * 0.75;
        }
        const orbitSpeed = 4.65;
        const targetVx = nx * radialSpeed + tx * orbitSpeed;
        const targetVz = nz * radialSpeed + tz * orbitSpeed;
        const blend = Math.min(1, dt * 5.8);
        enemy.vx += (targetVx - enemy.vx) * blend;
        enemy.vz += (targetVz - enemy.vz) * blend;
        enemy.x += enemy.vx * dt;
        enemy.z += enemy.vz * dt;
        clampEnemyPositionInArena(enemy);

        if (enemy.stateTimer >= enemy.stateDuration) {
          beginTelegraphCharge(
            enemy,
            missionTimeSec,
            playerX,
            playerZ,
            playerVx,
            playerVz,
          );
        }
      } else if (enemy.state === 'telegraph_charge') {
        // チャージ中もわずかに側面ホバー維持で臨場感を演出
        enemy.vx *= Math.max(0, 1 - dt * 6.5);
        enemy.vz *= Math.max(0, 1 - dt * 6.5);
        if (
          missionTimeSec >= enemy.chargeImpactMissionTimeSec ||
          enemy.stateTimer >= enemy.stateDuration
        ) {
          emitDroneVisualBolt(enemy, playerY);
          enemy.state = 'attack_release';
          enemy.stateTimer = 0;
          enemy.stateDuration = DRONE_ATTACK_RELEASE_SEC;
          enemy.currentAttackId = null;
        }
      } else if (enemy.state === 'attack_release') {
        if (enemy.stateTimer >= enemy.stateDuration) {
          enemy.state = 'recovery';
          enemy.stateTimer = 0;
          enemy.stateDuration = DRONE_RECOVERY_SEC;
        }
      } else if (enemy.state === 'recovery') {
        enemy.yaw = stepYawToward(enemy.yaw, yawToPlayer, dt * 3.2);
        if (enemy.stateTimer >= enemy.stateDuration) {
          enemy.state = 'hover';
          enemy.stateTimer = 0;
          enemy.stateDuration = enemy.telegraphIntervalSec;
        }
      }
      return;
    }

    // -----------------------------------------------------------------------
    // 2.5) 遠距離スナイプ型ドローン SNIPER-DRONE-02 AI
    //      高高度・遠距離(18〜28m)維持 → 1.10s 細赤レーザー照準(柱遮断) → 高速弾発射
    // -----------------------------------------------------------------------
    if (enemy.kind === 'sniper_drone_02') {
      enemy.stateTimer += dt;

      if (enemy.state === 'hover') {
        enemy.sniperLaserActive = false;
        enemy.isArmored = false;
        enemy.yaw = stepYawToward(enemy.yaw, yawToPlayer, dt * 6.0);

        enemy.orbitFlipTimerSec -= dt;
        if (enemy.orbitFlipTimerSec <= 0) {
          enemy.orbitSign = enemy.orbitSign === 1 ? -1 : 1;
          enemy.orbitFlipTimerSec = 3.2 + (enemy.animPhase % 1.6);
        }

        const nx = distToPlayer > 0.001 ? toPlayerX / distToPlayer : 0;
        const nz = distToPlayer > 0.001 ? toPlayerZ / distToPlayer : 1;
        const tx = -nz * enemy.orbitSign;
        const tz = nx * enemy.orbitSign;

        let radialSpeed = 0;
        if (distToPlayer < VR_SNIPER_DRONE_CONSTANTS.PREFERRED_MIN_DIST_M) {
          radialSpeed = -5.4;
        } else if (distToPlayer > VR_SNIPER_DRONE_CONSTANTS.PREFERRED_MAX_DIST_M) {
          radialSpeed = 3.2;
        }
        const orbitSpeed = 3.4;
        const targetVx = nx * radialSpeed + tx * orbitSpeed;
        const targetVz = nz * radialSpeed + tz * orbitSpeed;
        const blend = Math.min(1, dt * 4.8);
        enemy.vx += (targetVx - enemy.vx) * blend;
        enemy.vz += (targetVz - enemy.vz) * blend;
        enemy.x += enemy.vx * dt;
        enemy.z += enemy.vz * dt;
        clampEnemyPositionInArena(enemy);

        if (enemy.stateTimer >= enemy.stateDuration) {
          beginTelegraphCharge(
            enemy,
            missionTimeSec,
            playerX,
            playerZ,
            playerVx,
            playerVz,
            playerY,
          );
        }
      } else if (enemy.state === 'telegraph_charge') {
        enemy.vx *= Math.max(0, 1 - dt * 8.0);
        enemy.vz *= Math.max(0, 1 - dt * 8.0);
        const remainingSec = enemy.chargeImpactMissionTimeSec - missionTimeSec;
        const allowTrack =
          remainingSec > VR_SNIPER_DRONE_CONSTANTS.TRACK_CUTOFF_REMAINING_SEC;
        updateSniperLaserGeometry(enemy, playerX, playerY, playerZ, allowTrack);

        if (
          missionTimeSec >= enemy.chargeImpactMissionTimeSec ||
          enemy.stateTimer >= enemy.stateDuration
        ) {
          const endX = enemy.sniperLaserEndX;
          const endY = enemy.sniperLaserEndY;
          const endZ = enemy.sniperLaserEndZ;
          const blocked = enemy.sniperLaserBlockedByMonolith;
          emitDroneVisualBolt(enemy, playerY);
          enemy.sniperLaserActive = false;
          enemy.currentAttackId = null;
          enemy.state = 'attack_release';
          enemy.stateTimer = 0;
          enemy.stateDuration = 0.28;
          syncEnemySnapshotInPlace(enemy);
          callbacks?.onSniperFire?.(
            cloneSnapshot(enemy),
            endX,
            endY,
            endZ,
            blocked,
          );
        }
      } else if (enemy.state === 'attack_release') {
        enemy.sniperLaserActive = false;
        if (enemy.stateTimer >= enemy.stateDuration) {
          enemy.state = 'recovery';
          enemy.stateTimer = 0;
          enemy.stateDuration = VR_SNIPER_DRONE_CONSTANTS.RECOVERY_SEC;
        }
      } else if (enemy.state === 'recovery') {
        enemy.sniperLaserActive = false;
        enemy.yaw = stepYawToward(enemy.yaw, yawToPlayer, dt * 3.0);
        if (enemy.stateTimer >= enemy.stateDuration) {
          enemy.state = 'hover';
          enemy.stateTimer = 0;
          enemy.stateDuration = enemy.telegraphIntervalSec;
        }
      }
      return;
    }

    // -----------------------------------------------------------------------
    // 3) 二足歩行重装コンバットウォーカー SENTINEL-02 AI
    //    パターン①: 偏差3連プラズマ砲撃（0.55s赤発光＆チャージ音→先読み3連射）
    //    パターン②: 広域赤衝撃波リング（0.85s高視認リング予告→半径10m展開・ジャスト反転狙い目）
    // -----------------------------------------------------------------------
    enemy.stateTimer += dt;

    if (enemy.state === 'patrol') {
      enemy.isArmored = true;
      enemy.yaw = stepYawToward(enemy.yaw, yawToPlayer, dt * 4.8);

      const nx = distToPlayer > 0.001 ? toPlayerX / distToPlayer : 0;
      const nz = distToPlayer > 0.001 ? toPlayerZ / distToPlayer : 1;
      const tx = -nz * enemy.orbitSign;
      const tz = nx * enemy.orbitSign;

      let moveSpeed = 0;
      let strafeSpeed = 0;
      if (distToPlayer > 8.5) {
        moveSpeed = 4.65;
        strafeSpeed = 0.9;
      } else if (distToPlayer < 4.2) {
        moveSpeed = -0.8;
        strafeSpeed = 2.2;
      } else {
        moveSpeed = 2.15;
        strafeSpeed = 1.65;
      }

      const targetVx = nx * moveSpeed + tx * strafeSpeed;
      const targetVz = nz * moveSpeed + tz * strafeSpeed;
      const blend = Math.min(1, dt * 5.2);
      enemy.vx += (targetVx - enemy.vx) * blend;
      enemy.vz += (targetVz - enemy.vz) * blend;
      enemy.x += enemy.vx * dt;
      enemy.z += enemy.vz * dt;
      clampEnemyPositionInArena(enemy);

      const horizSpeed = Math.hypot(enemy.vx, enemy.vz);
      enemy.walkCyclePhase += dt * (2.2 + horizSpeed * 1.15);
      // リグ未搭載フォールバック時のみ walkCyclePhase ベースで足音発火（リグ搭載時は Walk 位相 0.0/0.5 で厳密同期）
      if (!enemy.sentinelAnim) {
        const stepIdx = Math.floor(enemy.walkCyclePhase / Math.PI);
        if (stepIdx !== enemy.lastFootstepIndex && horizSpeed > 0.85) {
          enemy.lastFootstepIndex = stepIdx;
          const footSide = stepIdx % 2 === 0 ? 1 : -1;
          const footX = enemy.x + footSide * 0.65 * Math.cos(enemy.yaw);
          const footZ = enemy.z - footSide * 0.65 * Math.sin(enemy.yaw);
          syncEnemySnapshotInPlace(enemy);
          callbacks?.onSentinelFootstep?.(
            cloneSnapshot(enemy),
            distToPlayer,
            footX,
            footZ,
          );
        }
      }

      // クールダウン完了で距離にかかわらず必ず能動攻撃へ遷移（遠距離空振り・攻撃停止を根治）
      if (enemy.stateTimer >= enemy.stateDuration) {
        const shouldShockwave =
          distToPlayer <= 10.6 &&
          (enemy.sentinelLastAttackMode === 'plasma_burst' || distToPlayer <= 7.2);
        if (shouldShockwave) {
          beginTelegraphCharge(enemy, missionTimeSec, playerX, playerZ);
        } else {
          beginSentinelPlasmaCharge(enemy, missionTimeSec, playerX, playerZ);
        }
      }
    } else if (enemy.state === 'telegraph_charge') {
      enemy.isArmored = true;
      enemy.vx *= Math.max(0, 1 - dt * 10.0);
      enemy.vz *= Math.max(0, 1 - dt * 10.0);
      if (enemy.sentinelAttackMode === 'plasma_burst') {
        enemy.yaw = stepYawToward(enemy.yaw, yawToPlayer, dt * 6.5);
      }
      if (
        missionTimeSec >= enemy.chargeImpactMissionTimeSec ||
        enemy.stateTimer >= enemy.stateDuration
      ) {
        enemy.state = 'attack_release';
        enemy.stateTimer = 0;
        enemy.currentAttackId = null;
        if (enemy.sentinelAttackMode === 'plasma_burst') {
          enemy.stateDuration =
            SENTINEL_PLASMA_BURST_INTERVAL_SEC * SENTINEL_PLASMA_BURST_COUNT + 0.14;
          // 1発目を即座に発射
          emitSentinelPlasmaShot(
            enemy,
            playerX,
            playerY,
            playerZ,
            playerVx,
            playerVz,
          );
          enemy.burstRemaining = Math.max(0, enemy.burstRemaining - 1);
          enemy.burstCooldownSec = SENTINEL_PLASMA_BURST_INTERVAL_SEC;
        } else {
          enemy.stateDuration = SENTINEL_ATTACK_RELEASE_SEC;
          // 衝撃波踏み下ろし時の重低音ステップ＆カメラ揺れも連動
          syncEnemySnapshotInPlace(enemy);
          callbacks?.onSentinelFootstep?.(cloneSnapshot(enemy), Math.min(distToPlayer, 4.0));
        }
      }
    } else if (enemy.state === 'attack_release') {
      enemy.isArmored = true;
      if (enemy.sentinelAttackMode === 'plasma_burst') {
        enemy.yaw = stepYawToward(enemy.yaw, yawToPlayer, dt * 7.2);
        if (enemy.burstRemaining > 0) {
          enemy.burstCooldownSec -= dt;
          if (enemy.burstCooldownSec <= 0) {
            emitSentinelPlasmaShot(
              enemy,
              playerX,
              playerY,
              playerZ,
              playerVx,
              playerVz,
            );
            enemy.burstRemaining -= 1;
            enemy.burstCooldownSec = SENTINEL_PLASMA_BURST_INTERVAL_SEC;
          }
        }
        if (enemy.burstRemaining <= 0 && enemy.stateTimer >= enemy.stateDuration) {
          enemy.state = 'recovery';
          enemy.stateTimer = 0;
          enemy.stateDuration = SENTINEL_PLASMA_RECOVERY_SEC;
          enemy.isArmored = false;
        }
      } else if (enemy.stateTimer >= enemy.stateDuration) {
        enemy.state = 'recovery';
        enemy.stateTimer = 0;
        enemy.stateDuration = SENTINEL_RECOVERY_SEC;
        enemy.isArmored = false;
      }
    } else if (enemy.state === 'recovery') {
      enemy.isArmored = false;
      enemy.yaw = stepYawToward(enemy.yaw, yawToPlayer, dt * 2.2);
      if (enemy.stateTimer >= enemy.stateDuration) {
        enemy.state = 'patrol';
        enemy.stateTimer = 0;
        enemy.stateDuration = enemy.telegraphIntervalSec;
        enemy.isArmored = true;
      }
    }

    if (enemy.sentinelAnim) {
      updateSentinelRiggedAnimation(enemy, dt, distToPlayer);
    }
  }

  // =========================================================================
  // 3D ビジュアル＆関節アニメーション更新（毎フレーム GC ゼロ）
  // =========================================================================

  function updateEnemyVisual(
    enemy: EnemyRuntime,
    missionTimeSec: number,
    dt: number,
  ): void {
    const t = enemy.animPhase;
    const hp01 = enemy.maxHp > 0 ? clamp01(enemy.hp / enemy.maxHp) : 0;
    const hitFlash01 =
      enemy.hitFlashTimer > 0 ? clamp01(enemy.hitFlashTimer / 0.14) : 0;
    const novaFlash01 =
      enemy.novaFlashTimer > 0 ? clamp01(enemy.novaFlashTimer / 0.42) : 0;
    const flash01 = Math.max(hitFlash01, novaFlash01);

    // 撃破シーケンス：ATLAS-01 は Defeat クリップで重厚に崩れ落ちる専用演出、小型敵は赤熱過負荷→爆散消失
    if (!enemy.alive || enemy.state === 'defeated') {
      enemy.rootGroup.position.set(enemy.x, enemy.y, enemy.z);

      if (enemy.kind === 'boss_atlas_01') {
        enemy.rootGroup.visible = true;
        enemy.modelWrapper.position.set(0, 0, 0);
        enemy.modelWrapper.scale.set(1, 1, 1);
        const wobbleDecay = Math.max(0, 1 - enemy.defeatAnimTimer / 1.5);
        enemy.modelWrapper.rotation.set(
          0,
          0,
          Math.sin(enemy.defeatAnimTimer * 28) * 0.03 * wobbleDecay,
        );
        if (enemy.bossCoreMesh) {
          enemy.bossCoreMesh.visible = false;
        }
        if (enemy.glbInstance) {
          const mats = enemy.glbInstance.materials;
          const coolT = clamp01(enemy.defeatAnimTimer / 1.8);
          const spark = 0.5 + 0.5 * Math.sin(enemy.defeatAnimTimer * 24);
          for (let m = 0; m < mats.length; m += 1) {
            const rec = mats[m];
            SCRATCH_COLOR_A.copy(rec.baseColor).lerp(COLOR_DARK_OFF, coolT * 0.65);
            SCRATCH_COLOR_B.copy(COLOR_RED_HOT).lerp(COLOR_ORANGE_ALERT, spark);
            rec.material.color.copy(SCRATCH_COLOR_A);
            rec.material.emissive.copy(SCRATCH_COLOR_B);
            rec.material.emissiveIntensity = (1 - coolT) * (1.8 + spark * 1.4);
          }
        }
        return;
      }

      const dur = enemy.kind === 'sentinel_02' ? 0.65 : 0.55;
      const flashPhaseSec = enemy.kind === 'hologram_target' ? 0.04 : 0.085;
      const vanishEndSec = enemy.kind === 'sentinel_02' ? 0.28 : 0.22;
      const p = clamp01(enemy.defeatAnimTimer / dur);
      if (p >= 1 || enemy.defeatAnimTimer >= vanishEndSec) {
        enemy.rootGroup.visible = false;
        if (enemy.droneThruster) {
          enemy.droneThruster.group.visible = false;
        }
        return;
      }

      const inRedFlash = enemy.defeatAnimTimer < flashPhaseSec;
      const vanishT = inRedFlash
        ? 0
        : clamp01((enemy.defeatAnimTimer - flashPhaseSec) / Math.max(0.01, vanishEndSec - flashPhaseSec));
      const baseHeightScale =
        enemy.kind === 'sentinel_02' && enemy.sentinelParts !== null ? 1.66 : 1.0;

      if (inRedFlash) {
        const swell = (1.0 + (enemy.defeatAnimTimer / flashPhaseSec) * 0.06) * baseHeightScale;
        enemy.modelWrapper.scale.set(swell, swell, swell);
        enemy.modelWrapper.rotation.z = Math.sin(enemy.defeatAnimTimer * 180) * 0.045;
      } else {
        const easeOut = 1 - (1 - vanishT) * (1 - vanishT);
        const shrink = Math.max(0.01, (1 - easeOut * 0.96) * baseHeightScale);
        enemy.modelWrapper.scale.set(shrink, shrink * (1 - easeOut * 0.25), shrink);
        enemy.modelWrapper.rotation.x = easeOut * 0.42;
        enemy.modelWrapper.rotation.z = Math.sin(vanishT * 24) * 0.09 * (1 - vanishT);
      }

      const shadowShrink = Math.max(0.01, 1 - vanishT);
      enemy.shadowMesh.scale.set(
        enemy.baseShadowScale * shadowShrink,
        1,
        enemy.baseShadowScale * shadowShrink,
      );

      if (enemy.droneThruster) {
        enemy.droneThruster.group.visible = !inRedFlash ? false : true;
        enemy.droneThruster.outerMat.opacity = inRedFlash ? 0.35 : 0;
        enemy.droneThruster.coreMat.opacity = inRedFlash ? 0.45 : 0;
      }

      const hotMix = inRedFlash ? 1.0 : Math.max(0, 1 - vanishT * 1.4);
      if (enemy.holoParts) {
        enemy.holoParts.coreMat.emissive.copy(inRedFlash ? COLOR_WHITE_FLASH : COLOR_DARK_OFF);
        enemy.holoParts.coreMat.emissiveIntensity = inRedFlash ? 3.4 : 0.2 * (1 - vanishT);
        enemy.holoParts.ringMat.opacity = 0.7 * (1 - vanishT);
        enemy.holoParts.beamMat.opacity = 0.16 * (1 - vanishT);
      } else if (enemy.droneParts) {
        enemy.droneParts.visorMat.emissive.copy(inRedFlash ? COLOR_RED_HOT : COLOR_DARK_OFF);
        enemy.droneParts.visorMat.emissiveIntensity = inRedFlash ? 3.8 : 0.25 * (1 - vanishT);
        enemy.droneParts.armorMat.emissive.copy(COLOR_RED_HOT);
        enemy.droneParts.armorMat.emissiveIntensity = hotMix * 2.6;
        enemy.droneParts.thrusterMat.opacity = 0.5 * (1 - vanishT);
      } else if (enemy.sentinelParts) {
        enemy.sentinelParts.visorMat.emissive.copy(inRedFlash ? COLOR_WHITE_FLASH : COLOR_RED_HOT);
        enemy.sentinelParts.coreMat.emissive.copy(COLOR_RED_HOT);
        enemy.sentinelParts.visorMat.emissiveIntensity = inRedFlash ? 4.0 : 1.0 * (1 - vanishT);
        enemy.sentinelParts.coreMat.emissiveIntensity = inRedFlash ? 4.2 : 1.2 * (1 - vanishT);
        enemy.sentinelParts.armorMat.emissive.copy(COLOR_RED_HOT);
        enemy.sentinelParts.armorMat.emissiveIntensity = hotMix * 2.8;
      } else if (enemy.glbInstance) {
        const mats = enemy.glbInstance.materials;
        for (let m = 0; m < mats.length; m += 1) {
          const rec = mats[m];
          if (inRedFlash) {
            const flashProg = enemy.defeatAnimTimer / flashPhaseSec;
            SCRATCH_COLOR_A.copy(COLOR_RED_HOT).lerp(COLOR_WHITE_FLASH, flashProg * 0.55);
            rec.material.color.copy(SCRATCH_COLOR_A);
            rec.material.emissive.copy(SCRATCH_COLOR_A);
            rec.material.emissiveIntensity = 3.2 + flashProg * 2.0;
          } else {
            SCRATCH_COLOR_A.copy(COLOR_ORANGE_ALERT).lerp(COLOR_DARK_OFF, vanishT);
            rec.material.color.copy(SCRATCH_COLOR_A);
            rec.material.emissive.copy(COLOR_RED_HOT);
            rec.material.emissiveIntensity = 2.4 * (1 - vanishT);
          }
        }
      }
      return;
    }

    enemy.rootGroup.visible = true;

    // 被弾ノックバック微振動
    let shakeX = 0;
    let shakeZ = 0;
    if (enemy.hitShakeTimer > 0) {
      const amp = (enemy.hitShakeTimer / 0.16) * 0.075;
      shakeX = Math.sin(t * 95) * amp;
      shakeZ = Math.cos(t * 82) * amp;
    }

    // スタン帯電揺れ
    if (enemy.state === 'stunned') {
      shakeX += Math.sin(t * 62) * 0.045;
      shakeZ += Math.cos(t * 54) * 0.045;
    }

    enemy.rootGroup.position.set(enemy.x + shakeX, enemy.y, enemy.z + shakeZ);
    enemy.rootGroup.rotation.y = enemy.yaw;

    // スポーンポップインスケール（プロシージャル SENTINEL フォールバックは 1.66x で 2.7m 全高へ整合）
    let spawnScale = 1.0;
    if (enemy.state === 'spawn') {
      const p = clamp01(enemy.stateTimer / Math.max(0.01, enemy.stateDuration));
      // わずかにオーバーシュートする洗練されたホロ出現
      spawnScale = 0.08 + 0.92 * (1 - (1 - p) * (1 - p) * (1 - p));
    }
    const baseHeightScale =
      enemy.kind === 'sentinel_02' && enemy.sentinelParts !== null ? 1.66 : 1.0;
    const finalModelScale = spawnScale * baseHeightScale;
    enemy.modelWrapper.scale.set(finalModelScale, finalModelScale, finalModelScale);
    enemy.modelWrapper.rotation.set(0, 0, 0);

    const chargeProgress01 =
      enemy.state === 'telegraph_charge'
        ? clamp01(
            (missionTimeSec - enemy.chargeSpawnMissionTimeSec) /
              Math.max(
                0.01,
                enemy.chargeImpactMissionTimeSec - enemy.chargeSpawnMissionTimeSec,
              ),
          )
        : 0;
    const telegraphWindowSec =
      currentStageId === 'practice_abstract'
        ? VR_COMBAT_CONSTANTS.REVERSAL_WINDOW_PRACTICE_SEC
        : VR_COMBAT_CONSTANTS.REVERSAL_WINDOW_GOOD_SEC;
    const timeToImpact = enemy.chargeImpactMissionTimeSec - missionTimeSec;
    const inReversalWindow =
      enemy.state === 'telegraph_charge' &&
      timeToImpact >= -VR_COMBAT_CONSTANTS.FLOAT_EPS &&
      timeToImpact <= telegraphWindowSec + VR_COMBAT_CONSTANTS.FLOAT_EPS;

    // -----------------------------------------------------------------------
    // 1) ホログラムターゲット演出
    // -----------------------------------------------------------------------
    if (enemy.holoParts) {
      const p = enemy.holoParts;
      const bob = Math.sin(t * 2.6) * 0.085;
      p.corePivot.position.y = 1.28 + bob;

      const spinBoost =
        enemy.state === 'telegraph_charge' ? 1 + chargeProgress01 * 3.8 : 1.0;
      p.outerCrystal.rotation.y = t * 1.15 * spinBoost;
      p.outerCrystal.rotation.x = Math.sin(t * 1.4) * 0.25;
      p.innerCore.rotation.y = -t * 2.2 * spinBoost;
      p.innerCore.rotation.z = t * 1.3;

      // 互いに逆回転する二重シアンホログラムリング
      p.outerRingPivot.rotation.y = t * 1.45 * spinBoost;
      p.outerRingPivot.rotation.x =
        enemy.state === 'telegraph_charge'
          ? 0.42 * (1 - chargeProgress01 * 0.85)
          : 0.42 + Math.sin(t * 1.1) * 0.08;
      p.innerRingPivot.rotation.y = -t * 2.15 * spinBoost;
      p.innerRingPivot.rotation.z =
        enemy.state === 'stunned'
          ? -0.34 + Math.sin(t * 36) * 0.22
          : -0.34 + Math.cos(t * 1.3) * 0.09;

      p.crownUpper.position.y = 0.56 + Math.sin(t * 3.2) * 0.035;
      p.crownLower.position.y = -0.56 - Math.sin(t * 3.2) * 0.035;

      // HP に応じた発光色＋チャージ予兆（赤）→ 反転ウィンドウ（金／シアン閃光）＋ヒットフラッシュ
      SCRATCH_COLOR_A.copy(COLOR_CYAN_BRIGHT).lerp(
        COLOR_AMBER_WARN,
        (1 - hp01) * 0.65,
      );
      if (enemy.state === 'telegraph_charge') {
        const pulse = 0.5 + 0.5 * Math.sin(t * (12 + chargeProgress01 * 22));
        if (inReversalWindow) {
          SCRATCH_COLOR_A.copy(COLOR_REVERSAL_GOLD).lerp(
            COLOR_REVERSAL_CYAN_FLASH,
            pulse,
          );
        } else {
          SCRATCH_COLOR_A.lerp(COLOR_RED_HOT, 0.45 + pulse * 0.45);
        }
      } else if (enemy.state === 'stunned') {
        SCRATCH_COLOR_A.copy(COLOR_ELECTRIC_STUN);
      }
      if (flash01 > 0) {
        SCRATCH_COLOR_A.lerp(COLOR_WHITE_FLASH, flash01 * 0.9);
      }

      p.coreMat.emissive.copy(SCRATCH_COLOR_A);
      p.coreMat.emissiveIntensity =
        1.55 +
        (1 - hp01) * 0.55 +
        chargeProgress01 * 1.1 +
        (inReversalWindow ? 1.4 : 0) +
        flash01 * 1.8;
      p.shellMat.emissive.copy(SCRATCH_COLOR_A);
      p.shellMat.emissiveIntensity =
        0.95 + chargeProgress01 * 0.75 + (inReversalWindow ? 1.1 : 0) + flash01 * 1.4;
      p.ringMat.color.copy(SCRATCH_COLOR_A);
      p.ringMat.opacity = enemy.state === 'stunned' ? 0.48 : 0.86;
      p.beamMat.color.copy(SCRATCH_COLOR_A);
      p.beamMat.opacity = 0.16 + chargeProgress01 * 0.12;

      SCRATCH_COLOR_B.copy(COLOR_PEARL_BASE).lerp(COLOR_WHITE_FLASH, flash01 * 0.7);
      p.pedestalArmorMat.color.copy(SCRATCH_COLOR_B);
      p.pedestalArmorMat.emissiveIntensity = 0.16 + flash01 * 1.2;

      const sScale = enemy.baseShadowScale * spawnScale;
      enemy.shadowMesh.scale.set(sScale, 1, sScale);
      return;
    }

    // -----------------------------------------------------------------------
    // 2) 小型浮遊警備ドローン SEC-DRONE-01 演出
    // -----------------------------------------------------------------------
    if (enemy.droneParts) {
      const d = enemy.droneParts;
      const bob = Math.sin(t * 3.1) * 0.085;
      let recoilZ = 0;
      let pitchX = 0;
      let finAngle = 0.14 + Math.sin(t * 2.4) * 0.05;
      let finFlareY = 0;

      if (enemy.state === 'hover') {
        // 移動速度に応じたバンク角
        const rightVel =
          enemy.vx * Math.cos(enemy.yaw) - enemy.vz * Math.sin(enemy.yaw);
        d.bodyPivot.rotation.z = Math.max(-0.26, Math.min(0.26, -rightVel * 0.055));
        pitchX = 0.06;
      } else if (enemy.state === 'telegraph_charge') {
        d.bodyPivot.rotation.z = Math.sin(t * 42) * 0.03 * chargeProgress01;
        finAngle = 0.14 + chargeProgress01 * 0.56;
        finFlareY = -chargeProgress01 * 0.35;
        pitchX = -0.08 * chargeProgress01;
      } else if (enemy.state === 'attack_release') {
        const rp = clamp01(enemy.stateTimer / Math.max(0.01, enemy.stateDuration));
        const kick = Math.sin(rp * Math.PI);
        recoilZ = -0.22 * kick;
        pitchX = -0.24 * kick;
        finAngle = 0.62 * (1 - rp * 0.5);
        d.bodyPivot.rotation.z = 0;
      } else if (enemy.state === 'recovery') {
        finAngle = -0.22 + Math.sin(t * 4.0) * 0.04;
        pitchX = 0.14;
        d.bodyPivot.rotation.z = Math.sin(t * 2.2) * 0.05;
      } else if (enemy.state === 'stunned') {
        // 反転ひるみ／スタン時の明確な体勢崩れ（斜め傾き＋痙攣＋高度低下）
        const flinchTilt = enemy.flinchRemainingSec > 0 ? 0.34 : 0.18;
        finAngle = -0.82 + Math.sin(t * 48) * 0.12;
        pitchX = 0.28 + Math.cos(t * 36) * 0.1;
        d.bodyPivot.rotation.z = flinchTilt + Math.sin(t * 46) * 0.2;
      }

      const flinchDipY = enemy.flinchRemainingSec > 0 ? -0.2 : 0;
      const droneHoverY =
        enemy.kind === 'sniper_drone_02'
          ? VR_SNIPER_DRONE_CONSTANTS.HOVER_Y
          : DRONE_HOVER_Y;
      d.bodyPivot.position.set(0, droneHoverY + bob + flinchDipY, recoilZ);
      d.bodyPivot.rotation.x = pitchX;

      // 左右上下 4枚のスタビライザーフィン可動
      d.leftUpperFin.rotation.set(0, finFlareY, finAngle);
      d.rightUpperFin.rotation.set(0, -finFlareY, -finAngle);
      d.leftLowerFin.rotation.set(0, finFlareY, -finAngle * 0.72);
      d.rightLowerFin.rotation.set(0, -finFlareY, finAngle * 0.72);

      // 単眼光学レンズ高速点滅（予兆: 赤 → 反転受付ウィンドウ: 金／シアン閃光）
      if (enemy.state === 'telegraph_charge') {
        const strobe = 0.5 + 0.5 * Math.sin(t * (18 + chargeProgress01 * 34));
        if (inReversalWindow) {
          SCRATCH_COLOR_A.copy(COLOR_REVERSAL_GOLD).lerp(
            COLOR_REVERSAL_CYAN_FLASH,
            strobe,
          );
          d.visorMat.emissive.copy(SCRATCH_COLOR_A);
          d.visorMat.emissiveIntensity = 3.4 + strobe * 2.0;
          d.accentMat.emissive.copy(SCRATCH_COLOR_A);
          d.accentMat.emissiveIntensity = 2.8 + strobe * 1.8;
          const ringPulse = 1.18 + strobe * 0.22;
          d.visorRingMesh.scale.set(ringPulse, ringPulse, 1);
        } else {
          SCRATCH_COLOR_A.copy(COLOR_RED_HOT).lerp(
            COLOR_ORANGE_ALERT,
            strobe * 0.45,
          );
          d.visorMat.emissive.copy(SCRATCH_COLOR_A);
          d.visorMat.emissiveIntensity = 1.9 + strobe * 1.6 + chargeProgress01 * 0.8;
          d.accentMat.emissive.copy(SCRATCH_COLOR_A);
          d.accentMat.emissiveIntensity = 1.6 + strobe * 1.3;
          const ringPulse = 1 + strobe * 0.14;
          d.visorRingMesh.scale.set(ringPulse, ringPulse, 1);
        }
      } else if (enemy.state === 'stunned') {
        const spark = 0.5 + 0.5 * Math.sin(t * 44);
        SCRATCH_COLOR_A.copy(COLOR_ELECTRIC_STUN).lerp(
          COLOR_WHITE_FLASH,
          spark * 0.55,
        );
        d.visorMat.emissive.copy(SCRATCH_COLOR_A);
        d.visorMat.emissiveIntensity = 1.2 + spark * 1.4;
        d.accentMat.emissive.copy(SCRATCH_COLOR_A);
        d.accentMat.emissiveIntensity = 1.0 + spark * 1.2;
        d.visorRingMesh.scale.set(1, 1, 1);
      } else if (enemy.state === 'recovery') {
        d.visorMat.emissive.copy(COLOR_AMBER_WARN);
        d.visorMat.emissiveIntensity = 0.68;
        d.accentMat.emissive.copy(COLOR_AMBER_WARN);
        d.accentMat.emissiveIntensity = 0.55;
        d.visorRingMesh.scale.set(1, 1, 1);
      } else {
        d.visorMat.emissive.copy(
          enemy.kind === 'sniper_drone_02'
            ? COLOR_SNIPER_CORE_RED
            : COLOR_ORANGE_ALERT,
        );
        d.visorMat.emissiveIntensity = 1.55 + Math.sin(t * 5.0) * 0.2;
        d.accentMat.emissive.copy(
          enemy.kind === 'sniper_drone_02'
            ? COLOR_SNIPER_CORE_RED
            : COLOR_ORANGE_ALERT,
        );
        d.accentMat.emissiveIntensity = 1.25;
        d.visorRingMesh.scale.set(1, 1, 1);
      }

      // 被弾ヒットフラッシュ（白シアン）＋Phase 2 バリア赤脈動
      SCRATCH_COLOR_B.copy(
        enemy.kind === 'sniper_drone_02'
          ? COLOR_SNIPER_ARMOR_TINT
          : COLOR_PEARL_BASE,
      ).lerp(COLOR_WHITE_FLASH, flash01 * 0.8);
      d.armorMat.color.copy(SCRATCH_COLOR_B);
      const hasBarrier = externalDamageMultiplier < 0.999 && enemy.alive;
      if (flash01 > 0) {
        d.armorMat.emissive.copy(COLOR_CYAN_ICE);
      } else if (hasBarrier) {
        d.armorMat.emissive.copy(COLOR_RELAY_BARRIER_TINT);
      } else if (enemy.kind === 'sniper_drone_02') {
        d.armorMat.emissive.copy(COLOR_SNIPER_ARMOR_TINT);
      } else {
        d.armorMat.emissive.copy(COLOR_CYAN_BRIGHT);
      }
      d.armorMat.emissiveIntensity =
        0.16 +
        flash01 * 1.45 +
        (enemy.state === 'stunned' ? 0.35 : 0) +
        (hasBarrier ? 0.32 + Math.sin(t * 6.0) * 0.14 : 0);

      d.thrusterMat.opacity =
        enemy.state === 'stunned' ? 0.28 : 0.72 + Math.sin(t * 14) * 0.14;
      const tScale = 0.92 + Math.sin(t * 14) * 0.12;
      d.thrusterGlow.scale.set(tScale, tScale, 1);

      const shadowS = enemy.baseShadowScale * spawnScale * (1 - bob * 0.6);
      enemy.shadowMesh.scale.set(shadowS, 1, shadowS);
      return;
    }

    // -----------------------------------------------------------------------
    // 3) 二足歩行巡回センチネル SENTINEL-02 関節アニメーション＆装甲状態表現
    // -----------------------------------------------------------------------
    if (enemy.sentinelParts) {
      const s = enemy.sentinelParts;

      let pelvisY = 0.78;
      let torsoPitch = 0;
      let torsoYaw = 0;
      let headYaw = 0;
      let leftHipX = 0;
      let rightHipX = 0;
      let leftKneeX = 0;
      let rightKneeX = 0;
      let leftAnkleX = 0;
      let rightAnkleX = 0;
      let leftShX = 0;
      let rightShX = 0;
      let leftShZ = 0.08;
      let rightShZ = -0.08;
      let leftElbX = -0.35;
      let rightElbX = -0.35;
      let ventOpen = 0;

      if (enemy.state === 'patrol' || enemy.state === 'spawn') {
        const speed = Math.hypot(enemy.vx, enemy.vz);
        const strideAmp = Math.min(1, speed / 3.0);
        const wc = enemy.walkCyclePhase;
        const sinW = Math.sin(wc);
        const cosW = Math.cos(wc);

        pelvisY = 0.78 + Math.abs(sinW) * 0.042 * strideAmp;
        torsoYaw = -sinW * 0.10 * strideAmp;
        torsoPitch = 0.06 * strideAmp;

        leftHipX = sinW * 0.44 * strideAmp;
        rightHipX = -sinW * 0.44 * strideAmp;
        leftKneeX = Math.max(0, -cosW) * 0.46 * strideAmp;
        rightKneeX = Math.max(0, cosW) * 0.46 * strideAmp;
        leftAnkleX = -(leftHipX + leftKneeX) * 0.55;
        rightAnkleX = -(rightHipX + rightKneeX) * 0.55;

        leftShX = -sinW * 0.34 * strideAmp;
        rightShX = sinW * 0.34 * strideAmp;
        leftElbX = -0.42 - Math.max(0, -sinW) * 0.22 * strideAmp;
        rightElbX = -0.42 - Math.max(0, sinW) * 0.22 * strideAmp;
      } else if (enemy.state === 'telegraph_charge') {
        // 右脚を高く振り上げて踏み込み構え（大リング衝撃波チャージ）
        const lift = 1 - (1 - chargeProgress01) * (1 - chargeProgress01);
        pelvisY = 0.78 - 0.06 * lift;
        torsoPitch = -0.14 * lift;
        torsoYaw = -0.18 * lift;
        rightHipX = -0.96 * lift;
        rightKneeX = 1.12 * lift;
        rightAnkleX = -0.18 * lift;
        leftHipX = 0.14 * lift;
        leftKneeX = 0.18 * lift;
        leftAnkleX = -0.32 * lift;
        leftShZ = 0.08 + 0.58 * lift;
        rightShZ = -0.08 - 0.58 * lift;
        leftShX = -0.32 * lift;
        rightShX = -0.32 * lift;
        leftElbX = -0.72;
        rightElbX = -0.72;
        headYaw = Math.sin(t * 36) * 0.04 * chargeProgress01;
      } else if (enemy.state === 'attack_release') {
        // 力強い踏み下ろしモーション
        const rp = clamp01(enemy.stateTimer / Math.max(0.01, enemy.stateDuration));
        const slam = rp < 0.35 ? rp / 0.35 : 1 - (rp - 0.35) / 0.65;
        pelvisY = 0.78 - 0.14 * slam;
        torsoPitch = 0.22 * slam;
        rightHipX = -0.18 * (1 - slam);
        rightKneeX = 0.38 * slam;
        leftKneeX = 0.32 * slam;
        leftAnkleX = -0.32 * slam;
        rightAnkleX = -0.32 * slam;
        leftShZ = 0.36 * (1 - rp);
        rightShZ = -0.36 * (1 - rp);
        leftShX = 0.38 * slam;
        rightShX = 0.38 * slam;
        leftElbX = -0.25;
        rightElbX = -0.25;
      } else if (enemy.state === 'recovery') {
        // オーバーヒート硬直（装甲ベント開放・反撃大チャンス 1.25×）
        pelvisY = 0.72;
        torsoPitch = 0.24 + Math.sin(t * 5.0) * 0.03;
        leftKneeX = 0.24;
        rightKneeX = 0.24;
        leftAnkleX = -0.24;
        rightAnkleX = -0.24;
        leftShZ = 0.24;
        rightShZ = -0.24;
        leftShX = 0.22;
        rightShX = 0.22;
        leftElbX = -0.18;
        rightElbX = -0.18;
        ventOpen = 0.68;
      } else if (enemy.state === 'stunned') {
        // 帯電スタン（装甲開放＋高速痙攣）
        pelvisY = 0.71;
        torsoPitch = 0.16 + Math.sin(t * 36) * 0.05;
        torsoYaw = Math.cos(t * 42) * 0.12;
        headYaw = Math.sin(t * 54) * 0.24;
        leftKneeX = 0.26;
        rightKneeX = 0.26;
        leftAnkleX = -0.26;
        rightAnkleX = -0.26;
        leftShZ = 0.42 + Math.sin(t * 48) * 0.1;
        rightShZ = -0.42 - Math.cos(t * 48) * 0.1;
        leftElbX = -0.5;
        rightElbX = -0.5;
        ventOpen = 0.85;
      }

      s.pelvisPivot.position.y = pelvisY;
      s.torsoPivot.rotation.set(torsoPitch, torsoYaw, 0);
      s.headPivot.rotation.set(0, headYaw, 0);
      s.leftVentPlate.rotation.y = ventOpen;
      s.rightVentPlate.rotation.y = -ventOpen;

      s.leftShoulderPivot.rotation.set(leftShX, 0, leftShZ);
      s.rightShoulderPivot.rotation.set(rightShX, 0, rightShZ);
      s.leftElbowPivot.rotation.x = leftElbX;
      s.rightElbowPivot.rotation.x = rightElbX;

      s.leftHipPivot.rotation.x = leftHipX;
      s.rightHipPivot.rotation.x = rightHipX;
      s.leftKneePivot.rotation.x = leftKneeX;
      s.rightKneePivot.rotation.x = rightKneeX;
      s.leftAnklePivot.rotation.x = leftAnkleX;
      s.rightAnklePivot.rotation.x = rightAnkleX;

      // バイザー＆胸部リアクター発光制御（予兆: 赤 → 反転受付ウィンドウ: 金／シアン閃光）
      if (enemy.state === 'telegraph_charge') {
        const strobe = 0.5 + 0.5 * Math.sin(t * (14 + chargeProgress01 * 28));
        if (inReversalWindow) {
          SCRATCH_COLOR_A.copy(COLOR_REVERSAL_GOLD).lerp(
            COLOR_REVERSAL_CYAN_FLASH,
            strobe,
          );
          s.visorMat.emissive.copy(SCRATCH_COLOR_A);
          s.visorMat.emissiveIntensity = 3.2 + strobe * 2.0;
          s.coreMat.emissive.copy(SCRATCH_COLOR_A);
          s.coreMat.emissiveIntensity = 3.6 + strobe * 2.2;
        } else {
          SCRATCH_COLOR_A.copy(COLOR_RED_HOT).lerp(
            COLOR_ORANGE_ALERT,
            strobe * 0.4,
          );
          s.visorMat.emissive.copy(SCRATCH_COLOR_A);
          s.visorMat.emissiveIntensity = 1.9 + strobe * 1.4;
          s.coreMat.emissive.copy(SCRATCH_COLOR_A);
          s.coreMat.emissiveIntensity = 2.1 + strobe * 1.6;
        }
      } else if (enemy.state === 'recovery' || enemy.state === 'stunned') {
        const pulse = 0.5 + 0.5 * Math.sin(t * (enemy.state === 'stunned' ? 40 : 9));
        SCRATCH_COLOR_A.copy(COLOR_SENTINEL_VULN).lerp(
          COLOR_WHITE_FLASH,
          pulse * 0.5,
        );
        s.visorMat.emissive.copy(SCRATCH_COLOR_A);
        s.visorMat.emissiveIntensity = 1.2 + pulse * 1.0;
        s.coreMat.emissive.copy(SCRATCH_COLOR_A);
        s.coreMat.emissiveIntensity = 1.8 + pulse * 1.2;
      } else {
        s.visorMat.emissive.copy(COLOR_AMBER_WARN);
        s.visorMat.emissiveIntensity = 1.55;
        s.coreMat.emissive.copy(COLOR_ORANGE_ALERT);
        s.coreMat.emissiveIntensity = 1.65 + Math.sin(t * 4.5) * 0.25;
      }

      // 被弾フラッシュ（白シアン）
      SCRATCH_COLOR_B.copy(COLOR_PEARL_BASE).lerp(COLOR_WHITE_FLASH, flash01 * 0.78);
      s.armorMat.color.copy(SCRATCH_COLOR_B);
      s.armorMat.emissive.copy(
        enemy.isArmored ? COLOR_CYAN_BRIGHT : COLOR_SENTINEL_VULN,
      );
      s.armorMat.emissiveIntensity =
        0.16 + flash01 * 1.35 + (!enemy.isArmored ? 0.28 : 0);

      const shadowS = enemy.baseShadowScale * spawnScale;
      enemy.shadowMesh.scale.set(shadowS, 1, shadowS);
      return;
    }

    // 実 GLB（または外部オーバーライド）時の行動演出：ホバリング・移動傾き・スラスター噴射・リグ接地同期・赤→金シアン発光テレグラフ・被弾フラッシュ
    let glbShadowMult = 1.0;
    if (enemy.kind === 'sec_drone_01' || enemy.kind === 'sniper_drone_02') {
      const bob = Math.sin(t * 3.1) * 0.085;
      const safeDt = Math.max(0.004, dt);
      const sinY = Math.sin(enemy.yaw);
      const cosY = Math.cos(enemy.yaw);
      // ドローンローカル座標系の前進速度 (+Z) と右方向速度 (-cosY, +sinY)
      const fwdVel = enemy.vx * sinY + enemy.vz * cosY;
      const rightVel = -enemy.vx * cosY + enemy.vz * sinY;
      const accelMag = Math.hypot(
        (enemy.vx - enemy.prevVx) / safeDt,
        (enemy.vz - enemy.prevVz) / safeDt,
      );
      const yawRate = wrapAngleRad(enemy.yaw - enemy.prevYaw) / safeDt;
      const speedMag = Math.hypot(enemy.vx, enemy.vz);

      let recoilZ = 0;
      let targetPitchX = 0;
      let targetRollZ = 0;
      let targetBoost01 = clamp01(
        speedMag / 6.2 + Math.min(0.65, accelMag / 14.0) + Math.min(0.45, Math.abs(yawRate) / 5.5),
      );

      if (enemy.state === 'hover') {
        targetPitchX = Math.max(-0.24, Math.min(0.32, fwdVel * 0.058 + 0.04));
        targetRollZ = Math.max(
          -0.40,
          Math.min(0.40, rightVel * 0.064 + yawRate * 0.052),
        );
      } else if (enemy.state === 'telegraph_charge') {
        targetRollZ = Math.sin(t * 42) * 0.035 * chargeProgress01;
        targetPitchX = -0.11 * chargeProgress01;
        targetBoost01 = Math.max(targetBoost01, 0.55 + chargeProgress01 * 0.45);
      } else if (enemy.state === 'attack_release') {
        const rp = clamp01(enemy.stateTimer / Math.max(0.01, enemy.stateDuration));
        const kick = Math.sin(rp * Math.PI);
        recoilZ = -0.22 * kick;
        targetPitchX = -0.24 * kick;
        targetRollZ = 0;
        targetBoost01 = Math.max(targetBoost01, 0.9 * kick);
      } else if (enemy.state === 'recovery') {
        targetPitchX = 0.14;
        targetRollZ = Math.sin(t * 2.2) * 0.06;
        targetBoost01 = 0.25;
      } else if (enemy.state === 'stunned') {
        const flinchTilt = enemy.flinchRemainingSec > 0 ? 0.36 : 0.14;
        targetPitchX = 0.28 + Math.cos(t * 36) * 0.1;
        targetRollZ = flinchTilt + Math.sin(t * 46) * 0.22;
        targetBoost01 = 0.08;
      }

      const tiltBlend = 1 - Math.exp(-safeDt * 8.2);
      enemy.flightPitchX += (targetPitchX - enemy.flightPitchX) * tiltBlend;
      enemy.flightRollZ += (targetRollZ - enemy.flightRollZ) * tiltBlend;
      enemy.thrusterBoost01 += (targetBoost01 - enemy.thrusterBoost01) * (1 - Math.exp(-safeDt * 10.5));
      enemy.prevVx = enemy.vx;
      enemy.prevVz = enemy.vz;
      enemy.prevYaw = enemy.yaw;

      const flinchDipY = enemy.flinchRemainingSec > 0 ? -0.22 : 0;
      const hoverY =
        enemy.kind === 'sniper_drone_02'
          ? VR_SNIPER_DRONE_CONSTANTS.HOVER_Y
          : DRONE_HOVER_Y;
      enemy.modelWrapper.position.set(0, hoverY + bob + flinchDipY, recoilZ);
      enemy.modelWrapper.rotation.set(enemy.flightPitchX, 0, enemy.flightRollZ);
      glbShadowMult = 1 - bob * 0.6;

      // 背面＆下部シアン発光スラスター噴射コーン（加速・旋回で伸長＆高輝度化）
      if (enemy.droneThruster) {
        const th = enemy.droneThruster;
        th.group.visible = true;
        const boost = enemy.thrusterBoost01;
        const flicker = 0.92 + Math.sin(t * 46.0) * 0.08 + Math.cos(t * 71.0) * 0.05;
        const stunnedFactor = enemy.state === 'stunned' ? 0.28 : 1.0;

        const rearLen = (0.65 + boost * 1.15) * flicker * stunnedFactor;
        const rearRad = (0.78 + boost * 0.34) * (0.96 + Math.sin(t * 38.0) * 0.04);
        th.rearOuterMesh.scale.set(rearRad, rearLen, rearRad);
        th.rearCoreMesh.scale.set(rearRad * 0.85, rearLen * 0.92, rearRad * 0.85);

        const hoverLen = (0.62 + boost * 0.42 + Math.max(0, -bob) * 1.4) * flicker * stunnedFactor;
        const hoverRad = 0.78 + boost * 0.16;
        th.hoverOuterMesh.scale.set(hoverRad, hoverLen, hoverRad);
        th.hoverCoreMesh.scale.set(hoverRad * 0.8, hoverLen * 0.85, hoverRad * 0.8);

        th.outerMat.opacity = clamp01((0.46 + boost * 0.46) * stunnedFactor);
        th.coreMat.opacity = clamp01((0.68 + boost * 0.30) * stunnedFactor);
      }
    } else if (enemy.kind === 'sentinel_02') {
      if (enemy.sentinelAnim) {
        // リグ付き 11ボーン SENTINEL-02：骨格アニメーション自体が接地歩行・砲撃・衝撃波・怯みを表現するため
        // 外側 wrapper は厳密接地 (0, 0, 0)・無回転を維持して足滑りや床浮きをゼロにする
        enemy.modelWrapper.position.set(0, 0, 0);
        enemy.modelWrapper.rotation.set(0, 0, 0);
      } else {
        // クリップ未検出時のフォールバック：接地保護リフト付きプロシージャル揺れ
        let strideLift = 0;
        let pitchX = 0;
        let rollZ = 0;

        if (enemy.state === 'patrol' || enemy.state === 'spawn') {
          const speed = Math.hypot(enemy.vx, enemy.vz);
          const strideAmp = Math.min(1, speed / 3.2);
          const sinW = Math.sin(enemy.walkCyclePhase);
          strideLift = Math.abs(sinW) * 0.075 * strideAmp;
          rollZ = sinW * 0.044 * strideAmp;
          pitchX = 0.05 * strideAmp;
        } else if (enemy.state === 'telegraph_charge') {
          const lift = 1 - (1 - chargeProgress01) * (1 - chargeProgress01);
          pitchX = enemy.sentinelAttackMode === 'plasma_burst' ? -0.04 * lift : -0.075 * lift;
          rollZ = Math.sin(t * 38) * 0.025 * chargeProgress01;
        } else if (enemy.state === 'attack_release') {
          const rp = clamp01(enemy.stateTimer / Math.max(0.01, enemy.stateDuration));
          const slam = rp < 0.35 ? rp / 0.35 : 1 - (rp - 0.35) / 0.65;
          pitchX = enemy.sentinelAttackMode === 'plasma_burst' ? -0.055 * slam : 0.105 * slam;
        } else if (enemy.state === 'recovery') {
          pitchX = 0.08 + Math.sin(t * 5.0) * 0.015;
        } else if (enemy.state === 'stunned') {
          pitchX = 0.055 + Math.sin(t * 36) * 0.03;
          rollZ = Math.cos(t * 42) * 0.055;
        }

        const tiltGroundGuard = Math.abs(rollZ) * 1.08 + Math.abs(pitchX) * 0.58;
        enemy.modelWrapper.position.set(0, Math.max(0, strideLift + tiltGroundGuard), 0);
        enemy.modelWrapper.rotation.set(pitchX, 0, rollZ);
      }
    } else if (enemy.kind === 'boss_atlas_01') {
      // 4.5m 四脚ボスは骨格アニメーション自体が歩行・攻撃・ダウンを表現するため厳密接地維持
      enemy.modelWrapper.position.set(0, 0, 0);
      enemy.modelWrapper.rotation.set(0, 0, 0);
      if (enemy.bossOverclockHaloGroup) {
        const isAlive = enemy.alive;
        enemy.bossOverclockHaloGroup.visible = isAlive;
        if (isAlive) {
          const isPhase2 = enemy.bossLogic?.phase === 2;
          const spinRate = isPhase2 ? 2.6 : 1.45;
          enemy.bossOverclockHaloGroup.rotation.z += dt * spinRate;
          const innerRing = enemy.bossOverclockHaloGroup.children[1];
          if (innerRing) {
            innerRing.rotation.z -= dt * spinRate * 1.45;
          }
        }
      }
      if (enemy.bossCoreMesh && enemy.bossCoreMat) {
        const isBroken = enemy.bossLogic?.isBroken === true;
        const isPhase2 = enemy.bossLogic?.phase === 2;
        if (isBroken) {
          const pulse = 0.5 + 0.5 * Math.sin(t * 16.0);
          enemy.bossCoreMesh.visible = true;
          const s = 1.25 + pulse * 0.45;
          enemy.bossCoreMesh.scale.set(s, s, s);
          enemy.bossCoreMat.color.copy(COLOR_CYAN_ICE).lerp(COLOR_WHITE_FLASH, pulse * 0.7);
          enemy.bossCoreMat.opacity = 0.82 + pulse * 0.16;
        } else if (isPhase2 || enemy.state === 'telegraph_charge') {
          const pulse = 0.5 + 0.5 * Math.sin(t * 12.0);
          enemy.bossCoreMesh.visible = true;
          const s = 0.75 + pulse * 0.25;
          enemy.bossCoreMesh.scale.set(s, s, s);
          enemy.bossCoreMat.color.copy(inReversalWindow ? COLOR_REVERSAL_GOLD : COLOR_RED_HOT);
          enemy.bossCoreMat.opacity = 0.42 + pulse * 0.28;
        } else {
          enemy.bossCoreMesh.visible = false;
        }
      }
    } else {
      enemy.modelWrapper.position.set(0, Math.sin(t * 2.5) * 0.06, 0);
    }

    // 個体独立クローン済み GLB マテリアルへの攻撃テレグラフ（赤→金シアン閃光）・BREAK!発光・被弾フラッシュ・データバリア脈動適用
    if (enemy.glbInstance) {
      const mats = enemy.glbInstance.materials;
      const isBossBroken =
        enemy.kind === 'boss_atlas_01' && enemy.bossLogic?.isBroken === true;
      const isBossPhase2 =
        enemy.kind === 'boss_atlas_01' && enemy.bossLogic?.phase === 2;
      const hasDataBarrier =
        enemy.kind !== 'boss_atlas_01' &&
        enemy.alive &&
        externalDamageMultiplier < 0.999;

      for (let m = 0; m < mats.length; m += 1) {
        const rec = mats[m];
        SCRATCH_COLOR_A.copy(rec.baseColor);
        SCRATCH_COLOR_B.copy(rec.baseEmissive);
        let emIntensity = rec.baseEmissiveIntensity * (0.92 + Math.sin(t * 4.5) * 0.1);

        if (isBossBroken) {
          const spark = 0.5 + 0.5 * Math.sin(t * 18.0);
          SCRATCH_COLOR_A.lerp(COLOR_CYAN_ICE, 0.32 + spark * 0.24);
          SCRATCH_COLOR_B.copy(COLOR_CYAN_BRIGHT).lerp(COLOR_WHITE_FLASH, spark * 0.65);
          emIntensity = Math.max(1.85, rec.baseEmissiveIntensity * 2.2) + spark * 1.1;
        } else if (enemy.state === 'telegraph_charge') {
          const strobe = 0.5 + 0.5 * Math.sin(t * (16 + chargeProgress01 * 30));
          if (inReversalWindow) {
            SCRATCH_COLOR_A.lerp(
              strobe > 0.5 ? COLOR_REVERSAL_GOLD : COLOR_REVERSAL_CYAN_FLASH,
              0.38 + strobe * 0.25,
            );
            SCRATCH_COLOR_B.copy(COLOR_REVERSAL_GOLD).lerp(
              COLOR_REVERSAL_CYAN_FLASH,
              strobe,
            );
            emIntensity = Math.max(
              2.6,
              rec.baseEmissiveIntensity * (3.2 + strobe * 2.2),
            );
          } else {
            SCRATCH_COLOR_A.lerp(COLOR_RED_HOT, 0.2 + strobe * 0.26);
            SCRATCH_COLOR_B.lerp(COLOR_RED_HOT, 0.78);
            emIntensity =
              rec.baseEmissiveIntensity * (2.1 + strobe * 1.9 + chargeProgress01 * 0.9);
          }
        } else if (enemy.state === 'stunned') {
          const spark = 0.5 + 0.5 * Math.sin(t * 42);
          SCRATCH_COLOR_A.lerp(COLOR_ELECTRIC_STUN, 0.26 + spark * 0.28);
          SCRATCH_COLOR_B.copy(COLOR_ELECTRIC_STUN);
          emIntensity = rec.baseEmissiveIntensity * (0.75 + spark * 1.15);
        } else if (enemy.state === 'recovery') {
          const pulse = 0.5 + 0.5 * Math.sin(t * 9.0);
          SCRATCH_COLOR_A.lerp(
            COLOR_SENTINEL_VULN,
            enemy.kind === 'sentinel_02' ? 0.22 + pulse * 0.14 : 0.1,
          );
          emIntensity = rec.baseEmissiveIntensity * (0.55 + pulse * 0.35);
        } else if (isBossPhase2) {
          const heat = 0.5 + 0.5 * Math.sin(t * 7.0);
          SCRATCH_COLOR_B.lerp(COLOR_ORANGE_ALERT, 0.48 + heat * 0.24);
          emIntensity = Math.max(0.55, rec.baseEmissiveIntensity * (1.35 + heat * 0.45));
        } else if (hasDataBarrier) {
          const pulse = 0.5 + 0.5 * Math.sin(t * 6.5);
          SCRATCH_COLOR_B.lerp(COLOR_RELAY_BARRIER_TINT, 0.35 + pulse * 0.25);
          emIntensity = Math.max(
            0.48,
            rec.baseEmissiveIntensity * (1.2 + pulse * 0.4),
          );
        }

        if (novaFlash01 > 0) {
          SCRATCH_COLOR_A.lerp(COLOR_WHITE_FLASH, novaFlash01 * 0.92);
          SCRATCH_COLOR_B.copy(COLOR_CYAN_ICE).lerp(
            COLOR_WHITE_FLASH,
            novaFlash01 * 0.65,
          );
          emIntensity += novaFlash01 * 3.4;
        } else if (flash01 > 0) {
          SCRATCH_COLOR_A.lerp(COLOR_WHITE_FLASH, flash01 * 0.85);
          SCRATCH_COLOR_B.lerp(COLOR_WHITE_FLASH, flash01 * 0.75);
          emIntensity += flash01 * 2.4;
        }

        rec.material.color.copy(SCRATCH_COLOR_A);
        rec.material.emissive.copy(SCRATCH_COLOR_B);
        rec.material.emissiveIntensity = emIntensity;
      }
    }

    const shadowS = enemy.baseShadowScale * spawnScale * glbShadowMult;
    enemy.shadowMesh.scale.set(shadowS, 1, shadowS);
  }

  // =========================================================================
  // 公開ハンドルメソッド実装
  // =========================================================================

  function stopAndClearAll(): void {
    isRunning = false;
    activeRunId = 0;
    currentStageId = null;
    waveIndex = 1;
    totalWaves = 3;
    terminalActivatedCount = 0;
    practiceReversalDone = false;
    allWavesEnemiesCleared = false;
    holdWaveAdvance = false;
    awaitingNextWaveAdvance = false;
    externalDamageMultiplier = 1.0;
    sniperLaserRenderBuffer.length = 0;
    root.visible = false;
    clearEnemyInstances();
    syncWaveProgressCache();
  }

  function enforceSafetyMode(
    phase: VrScenePhase,
    accessMode: VrAccessMode,
  ): void {
    currentPhase = phase;
    currentAccessMode = accessMode;

    if (phase !== 'stage' || accessMode === 'disabled') {
      stopAndClearAll();
      return;
    }

    if (accessMode === 'family') {
      if (currentStageId !== 'practice_abstract') {
        stopAndClearAll();
        return;
      }
      for (let i = 0; i < enemies.length; i += 1) {
        if (enemies[i].kind !== 'hologram_target') {
          stopAndClearAll();
          return;
        }
      }
    }
  }

  function startStageRun(params: {
    runId: number;
    stageId: VrStageId;
    accessMode: VrAccessMode;
    missionTimeSec: number;
    holdWaveAdvance?: boolean;
  }): boolean {
    stopAndClearAll();

    if (isDisposed) return false;
    if (!Number.isInteger(params.runId) || params.runId <= 0) return false;
    if (params.accessMode === 'disabled') return false;
    if (
      params.stageId !== 'practice_abstract' &&
      params.stageId !== 'chapter1_lab' &&
      params.stageId !== 'chapter1_boss_atlas' &&
      params.stageId !== 'sector02_cyber_takeshiba'
    ) {
      return false;
    }
    // ファミリーモードでは機械戦・ボス戦ステージおよび機械敵を 100% 拒否
    if (params.accessMode === 'family' && params.stageId !== 'practice_abstract') {
      return false;
    }

    // ステージ別 GLB を事前プリロード（既に完了済みなら即時キャッシュから展開）
    if (params.stageId === 'chapter1_lab') {
      void preloadVrChapter1EnemyModels();
    } else if (params.stageId === 'chapter1_boss_atlas') {
      void preloadVrBossAtlas01Model();
    } else if (params.stageId === 'sector02_cyber_takeshiba') {
      void preloadVrChapter1EnemyModels();
      void preloadVrBossAtlas01Model();
    }

    isRunning = true;
    activeRunId = params.runId;
    currentPhase = 'stage';
    currentAccessMode = params.accessMode;
    currentStageId = params.stageId;
    activeArenaDef = getStageArenaDefinition(params.stageId);
    lastKnownMissionTimeSec = params.missionTimeSec;
    waveIndex = 1;
    totalWaves = getWavesForStage(params.stageId).length;
    terminalActivatedCount = 0;
    practiceReversalDone = false;
    allWavesEnemiesCleared = false;
    holdWaveAdvance = params.holdWaveAdvance === true;
    awaitingNextWaveAdvance = false;
    externalDamageMultiplier = 1.0;
    sniperLaserRenderBuffer.length = 0;
    attackSeq = 0;
    root.visible = true;

    spawnWave(1);
    syncBossHudCache();
    return true;
  }

  function advanceToNextWave(): boolean {
    if (
      isDisposed ||
      !isRunning ||
      currentPhase !== 'stage' ||
      currentAccessMode === 'disabled' ||
      !awaitingNextWaveAdvance ||
      waveIndex >= totalWaves
    ) {
      return false;
    }
    awaitingNextWaveAdvance = false;
    spawnWave(waveIndex + 1);
    return true;
  }

  function applyDamageToEnemy(
    enemyId: string,
    damage: number,
    stunSec = 0,
    armorDamage = 0,
  ): VrEnemyDamageResult {
    if (
      !isRunning ||
      currentPhase !== 'stage' ||
      currentAccessMode === 'disabled'
    ) {
      return { hit: false, defeated: false, armored: false, enemy: null };
    }

    for (let i = 0; i < enemies.length; i += 1) {
      const e = enemies[i];
      if (e.id === enemyId) {
        const res = applyDamageInternal(e, damage, stunSec, false, armorDamage);
        syncBossHudCache();
        return res;
      }
    }
    return { hit: false, defeated: false, armored: false, enemy: null };
  }

  function applyBossArmorDamage(
    enemyId: string,
    armorDamage: number,
  ): {
    hit: boolean;
    breakTriggered: boolean;
    enemy: VrEnemySnapshot | null;
  } {
    if (
      !isRunning ||
      currentPhase !== 'stage' ||
      currentAccessMode === 'disabled' ||
      armorDamage <= 0
    ) {
      return { hit: false, breakTriggered: false, enemy: null };
    }

    for (let i = 0; i < enemies.length; i += 1) {
      const e = enemies[i];
      if (
        e.kind === 'boss_atlas_01' &&
        e.alive &&
        e.state !== 'defeated' &&
        (enemyId.length === 0 || e.id === enemyId)
      ) {
        const res = applyDamageInternal(e, 0, 0, false, armorDamage);
        syncBossHudCache();
        return {
          hit: res.hit,
          breakTriggered: res.breakTriggered === true,
          enemy: res.enemy,
        };
      }
    }
    return { hit: false, breakTriggered: false, enemy: null };
  }

  function applyFlinchInternal(enemy: EnemyRuntime, flinchSec: number): boolean {
    if (!enemy.alive || enemy.state === 'defeated' || flinchSec <= 0) {
      return false;
    }
    // ATLAS-01 は通常ひるみで攻撃キャンセルされず、装甲ブレイク（BREAK!）時のみダウンする
    if (enemy.kind === 'boss_atlas_01') {
      enemy.hitFlashTimer = Math.max(enemy.hitFlashTimer, 0.16);
      enemy.hitShakeTimer = Math.max(enemy.hitShakeTimer, 0.18);
      syncEnemySnapshotInPlace(enemy);
      return true;
    }
    enemy.flinchRemainingSec = Math.max(enemy.flinchRemainingSec, flinchSec);
    enemy.stunRemainingSec = Math.max(enemy.stunRemainingSec, flinchSec);
    enemy.state = 'stunned';
    enemy.stateTimer = 0;
    enemy.stateDuration = enemy.stunRemainingSec;
    enemy.isArmored = false;
    enemy.currentAttackId = null;
    enemy.burstRemaining = 0;
    enemy.hitFlashTimer = 0.14;
    enemy.hitShakeTimer = 0.22;
    if (enemy.sentinelAnim && enemy.sentinelAnim.actions.hit) {
      enemy.sentinelAnim.hitReactRemainingSec = 0.45;
      enemy.sentinelAnim.hitReactCooldownSec = 0.5;
      transitionSentinelAnim(enemy.sentinelAnim, 'hit', 0.12, true);
    }
    syncEnemySnapshotInPlace(enemy);
    return true;
  }

  function applyFlinchToEnemy(enemyId: string, flinchSec: number): boolean {
    if (
      !isRunning ||
      currentPhase !== 'stage' ||
      currentAccessMode === 'disabled'
    ) {
      return false;
    }
    for (let i = 0; i < enemies.length; i += 1) {
      const e = enemies[i];
      if (e.id === enemyId) {
        return applyFlinchInternal(e, flinchSec);
      }
    }
    return false;
  }

  function applyEnemyKnockbackAndFlash(
    enemyId: string,
    originX: number,
    originZ: number,
    pushScale = 1.0,
  ): boolean {
    if (
      !isRunning ||
      currentPhase !== 'stage' ||
      currentAccessMode === 'disabled'
    ) {
      return false;
    }
    const safeScale = Math.max(0.2, Math.min(2.5, pushScale));
    for (let i = 0; i < enemies.length; i += 1) {
      const enemy = enemies[i];
      if (enemy.id !== enemyId || !enemy.alive || enemy.state === 'defeated') {
        continue;
      }
      const instantPushM =
        (enemy.kind === 'boss_atlas_01'
          ? 0.14
          : enemy.kind === 'sec_drone_01' || enemy.kind === 'sniper_drone_02'
            ? 0.65
            : enemy.kind === 'sentinel_02'
              ? 0.42
              : 0.3) * safeScale;
      const slideSpeedMps =
        (enemy.kind === 'boss_atlas_01'
          ? 2.2
          : enemy.kind === 'sec_drone_01' || enemy.kind === 'sniper_drone_02'
            ? 14.5
            : enemy.kind === 'sentinel_02'
              ? 9.2
              : 6.5) * safeScale;
      const pushOffset = computeZeroNovaKnockbackOffset(
        originX,
        originZ,
        enemy.x,
        enemy.z,
        instantPushM,
      );
      const slideVel = computeZeroNovaKnockbackOffset(
        originX,
        originZ,
        enemy.x,
        enemy.z,
        slideSpeedMps,
      );
      enemy.x += pushOffset.dx;
      enemy.z += pushOffset.dz;
      clampEnemyPositionInArena(enemy);
      enemy.knockbackVx = slideVel.dx;
      enemy.knockbackVz = slideVel.dz;
      enemy.knockbackTimer = 0.28;
      enemy.novaFlashTimer = 0.42;
      enemy.hitFlashTimer = Math.max(enemy.hitFlashTimer, 0.36);
      enemy.hitShakeTimer = Math.max(enemy.hitShakeTimer, 0.32);
      enemy.rootGroup.position.set(enemy.x, enemy.y, enemy.z);
      syncEnemySnapshotInPlace(enemy);
      return true;
    }
    return false;
  }

  function applyAreaNova(
    centerX: number,
    centerZ: number,
    radiusM: number,
    damage: number,
    stunSec: number,
    armorDamage = VR_BOSS_ATLAS_CONSTANTS.ARMOR_DMG_ZERO_NOVA,
  ): VrEnemyNovaResult {
    if (
      !isRunning ||
      currentPhase !== 'stage' ||
      currentAccessMode === 'disabled'
    ) {
      return { hitCount: 0, defeatedCount: 0, hitEnemies: [] };
    }

    // 先に対象 ID をスナップショット採取（ウェーブ進行で新規出現した敵への誤ヒットを完全防止）
    novaCandidateIds.length = 0;
    for (let i = 0; i < enemies.length; i += 1) {
      const e = enemies[i];
      if (!e.alive || e.state === 'defeated') continue;
      const dx = e.x - centerX;
      const dz = e.z - centerZ;
      const effectiveR = radiusM + e.hitRadiusM;
      if (dx * dx + dz * dz <= effectiveR * effectiveR) {
        novaCandidateIds.push(e.id);
      }
    }

    const hitEnemies: VrEnemySnapshot[] = [];
    let defeatedCount = 0;

    for (let k = 0; k < novaCandidateIds.length; k += 1) {
      const targetId = novaCandidateIds[k];
      for (let i = 0; i < enemies.length; i += 1) {
        const enemy = enemies[i];
        if (enemy.id === targetId) {
          // プレイヤー反対方向への明確なノックバック押し出し＋ひるみ＋白シアン発光フラッシュ
          const instantPushM =
            enemy.kind === 'boss_atlas_01'
              ? 0.14
              : enemy.kind === 'sec_drone_01' || enemy.kind === 'sniper_drone_02'
                ? 0.65
                : enemy.kind === 'sentinel_02'
                  ? 0.42
                  : 0.3;
          const slideSpeedMps =
            enemy.kind === 'boss_atlas_01'
              ? 2.2
              : enemy.kind === 'sec_drone_01' || enemy.kind === 'sniper_drone_02'
                ? 14.5
                : enemy.kind === 'sentinel_02'
                  ? 9.2
                  : 6.5;
          const pushOffset = computeZeroNovaKnockbackOffset(
            centerX,
            centerZ,
            enemy.x,
            enemy.z,
            instantPushM,
          );
          const slideVel = computeZeroNovaKnockbackOffset(
            centerX,
            centerZ,
            enemy.x,
            enemy.z,
            slideSpeedMps,
          );

          const res = applyDamageInternal(
            enemy,
            damage,
            stunSec,
            true,
            enemy.kind === 'boss_atlas_01' ? armorDamage : 0,
          );
          if (res.hit && res.enemy) {
            enemy.x += pushOffset.dx;
            enemy.z += pushOffset.dz;
            clampEnemyPositionInArena(enemy);
            enemy.knockbackVx = slideVel.dx;
            enemy.knockbackVz = slideVel.dz;
            enemy.knockbackTimer = 0.26;
            enemy.novaFlashTimer = 0.42;
            enemy.hitFlashTimer = Math.max(enemy.hitFlashTimer, 0.36);
            enemy.hitShakeTimer = Math.max(enemy.hitShakeTimer, 0.32);
            enemy.rootGroup.position.set(enemy.x, enemy.y, enemy.z);

            if (!res.defeated) {
              applyFlinchInternal(
                enemy,
                Math.max(stunSec, VR_COMBAT_CONSTANTS.REVERSAL_ENEMY_FLINCH_SEC),
              );
              enemy.novaFlashTimer = 0.42;
              enemy.hitFlashTimer = Math.max(enemy.hitFlashTimer, 0.36);
              enemy.hitShakeTimer = Math.max(enemy.hitShakeTimer, 0.32);
            } else {
              syncEnemySnapshotInPlace(enemy);
            }

            hitEnemies.push(cloneSnapshot(enemy));
            if (res.defeated) defeatedCount += 1;
          }
          break;
        }
      }
    }

    if (defeatedCount > 0) {
      evaluateWaveProgression();
    } else {
      syncWaveProgressCache();
    }
    syncBossHudCache();

    return {
      hitCount: hitEnemies.length,
      defeatedCount,
      hitEnemies,
    };
  }

  function applyAreaDamageAndFlinch(
    centerX: number,
    centerZ: number,
    radiusM: number,
    damage: number,
    flinchSec: number,
    armorDamage = 0,
  ): VrEnemyNovaResult {
    if (
      !isRunning ||
      currentPhase !== 'stage' ||
      currentAccessMode === 'disabled'
    ) {
      return { hitCount: 0, defeatedCount: 0, hitEnemies: [] };
    }

    novaCandidateIds.length = 0;
    for (let i = 0; i < enemies.length; i += 1) {
      const e = enemies[i];
      if (!e.alive || e.state === 'defeated') continue;
      const dx = e.x - centerX;
      const dz = e.z - centerZ;
      const effectiveR = radiusM + e.hitRadiusM;
      if (dx * dx + dz * dz <= effectiveR * effectiveR) {
        novaCandidateIds.push(e.id);
      }
    }

    const hitEnemies: VrEnemySnapshot[] = [];
    let defeatedCount = 0;

    for (let k = 0; k < novaCandidateIds.length; k += 1) {
      const targetId = novaCandidateIds[k];
      for (let i = 0; i < enemies.length; i += 1) {
        const enemy = enemies[i];
        if (enemy.id === targetId) {
          const res = applyDamageInternal(
            enemy,
            damage,
            0,
            true,
            enemy.kind === 'boss_atlas_01' ? armorDamage : 0,
          );
          if (res.hit && res.enemy) {
            if (!res.defeated && flinchSec > 0) {
              applyFlinchInternal(enemy, flinchSec);
            }
            hitEnemies.push(cloneSnapshot(enemy));
            if (res.defeated) defeatedCount += 1;
          }
          break;
        }
      }
    }

    if (defeatedCount > 0) {
      evaluateWaveProgression();
    } else {
      syncWaveProgressCache();
    }
    syncBossHudCache();

    return {
      hitCount: hitEnemies.length,
      defeatedCount,
      hitEnemies,
    };
  }

  function syncBossHudCache(): void {
    let foundBoss: EnemyRuntime | null = null;
    for (let i = 0; i < enemies.length; i += 1) {
      if (enemies[i].kind === 'boss_atlas_01') {
        foundBoss = enemies[i];
        break;
      }
    }
    if (!foundBoss || !foundBoss.bossLogic) {
      bossHudCache.active = false;
      bossLaserStateCache.active = false;
      return;
    }
    bossHudCache.active = true;
    bossHudCache.nameJa = foundBoss.bossProfile.nameJa;
    bossHudCache.codeName = foundBoss.bossProfile.codeName;
    bossHudCache.variantId = foundBoss.bossProfile.variantId;
    bossHudCache.warningBannerTitle = foundBoss.bossProfile.warningBannerTitle;
    bossHudCache.warningBannerSubtitle = foundBoss.bossProfile.warningBannerSubtitle;
    bossHudCache.hp = foundBoss.bossLogic.hp;
    bossHudCache.maxHp = foundBoss.bossLogic.maxHp;
    bossHudCache.armor = foundBoss.bossLogic.armor;
    bossHudCache.maxArmor = foundBoss.bossLogic.maxArmor;
    bossHudCache.isBroken = foundBoss.bossLogic.isBroken;
    bossHudCache.breakRemainingSec = foundBoss.bossLogic.breakRemainingSec;
    bossHudCache.breakDurationSec = VR_BOSS_ATLAS_CONSTANTS.BREAK_DURATION_SEC;
    bossHudCache.phase = foundBoss.bossLogic.phase;
    bossHudCache.activeAttack =
      foundBoss.state === 'telegraph_charge' || foundBoss.state === 'attack_release'
        ? foundBoss.bossAttackKind
        : null;
  }

  function setExternalDamageMultiplier(mult: number): void {
    externalDamageMultiplier =
      typeof mult === 'number' && Number.isFinite(mult)
        ? Math.max(0.2, Math.min(2.0, mult))
        : 1.0;
  }

  function applyGlobalFlinch(flinchSec: number): void {
    if (!isRunning || currentPhase !== 'stage' || flinchSec <= 0) return;
    for (let i = 0; i < enemies.length; i += 1) {
      const e = enemies[i];
      if (!e.alive || e.state === 'defeated' || e.kind === 'boss_atlas_01') {
        continue;
      }
      applyFlinchInternal(e, flinchSec);
      e.sniperLaserActive = false;
      syncEnemySnapshotInPlace(e);
    }
    rebuildActiveEnemiesCache();
  }

  function getSniperLaserRenderItems(): readonly VrSniperLaserRenderItem[] {
    return sniperLaserRenderBuffer;
  }

  function rebuildSniperLaserRenderBuffer(): void {
    sniperLaserRenderBuffer.length = 0;
    const goodWindowSec = VR_COMBAT_CONSTANTS.REVERSAL_WINDOW_GOOD_SEC;
    const perfectWindowSec = VR_COMBAT_CONSTANTS.REVERSAL_WINDOW_PERFECT_SEC;
    for (let i = 0; i < enemies.length; i += 1) {
      const e = enemies[i];
      if (
        !e.alive ||
        e.kind !== 'sniper_drone_02' ||
        e.state !== 'telegraph_charge' ||
        !e.sniperLaserActive
      ) {
        continue;
      }
      const totalDur = Math.max(
        0.01,
        e.chargeImpactMissionTimeSec - e.chargeSpawnMissionTimeSec,
      );
      const progress01 = clamp01(
        (lastKnownMissionTimeSec - e.chargeSpawnMissionTimeSec) / totalDur,
      );
      const remainingSec = e.chargeImpactMissionTimeSec - lastKnownMissionTimeSec;
      const isInReversalWindow =
        remainingSec >= -VR_COMBAT_CONSTANTS.FLOAT_EPS &&
        remainingSec <= goodWindowSec + VR_COMBAT_CONSTANTS.FLOAT_EPS;
      const isInPerfectWindow =
        remainingSec >= -VR_COMBAT_CONSTANTS.FLOAT_EPS &&
        remainingSec <= perfectWindowSec + VR_COMBAT_CONSTANTS.FLOAT_EPS;

      sniperLaserRenderBuffer.push({
        startX: e.x,
        startY: e.y + VR_SNIPER_DRONE_CONSTANTS.HOVER_Y,
        startZ: e.z,
        endX: e.sniperLaserEndX,
        endY: e.sniperLaserEndY,
        endZ: e.sniperLaserEndZ,
        blockedByMonolith: e.sniperLaserBlockedByMonolith,
        normalX: e.sniperLaserNormalX,
        normalZ: e.sniperLaserNormalZ,
        progress01,
        isInReversalWindow,
        isInPerfectWindow,
      });
    }
  }

  function getBossHudState(): VrBossHudSnapshot | null {
    return bossHudCache.active ? bossHudCache : null;
  }

  function getBossLaserRenderState(): VrBossLaserRenderState | null {
    return bossLaserStateCache.active ? bossLaserStateCache : null;
  }

  function notifyReversalSucceeded(missionTimeSec: number): void {
    lastKnownMissionTimeSec = missionTimeSec;
    if (
      !isRunning ||
      currentPhase !== 'stage' ||
      currentAccessMode === 'disabled'
    ) {
      return;
    }

    practiceReversalDone = true;

    // 練習室（practice_abstract）Step 2 / 3：反転成功による共鳴カウンターでもターゲット撃破が可能
    if (currentStageId === 'practice_abstract' && waveIndex >= 2) {
      let target: EnemyRuntime | null = null;
      for (let i = 0; i < enemies.length; i += 1) {
        const e = enemies[i];
        if (!e.alive || e.kind !== 'hologram_target') continue;
        if (
          e.state === 'telegraph_charge' ||
          e.state === 'attack_release' ||
          target === null
        ) {
          target = e;
          if (e.state === 'telegraph_charge') break;
        }
      }
      if (target) {
        const counterDamage = waveIndex === 2 ? HOLOGRAM_HP : HOLOGRAM_HP * 0.5;
        applyDamageInternal(target, counterDamage, 0.85, false);
      }
    }

    syncWaveProgressCache();
  }

  function notifyTerminalActivated(missionTimeSec: number): void {
    lastKnownMissionTimeSec = missionTimeSec;
    if (
      !isRunning ||
      currentPhase !== 'stage' ||
      currentAccessMode === 'disabled'
    ) {
      return;
    }
    terminalActivatedCount += 1;
    evaluateWaveProgression();
  }

  function update(
    dt: number,
    missionTimeSec: number,
    playerX: number,
    playerY: number,
    playerZ: number,
    playerVx = 0,
    playerVz = 0,
    enemyTimeScale = 1.0,
  ): void {
    lastKnownMissionTimeSec = missionTimeSec;

    if (
      isDisposed ||
      !isRunning ||
      currentPhase !== 'stage' ||
      currentAccessMode === 'disabled' ||
      currentStageId === null
    ) {
      if (root.visible) root.visible = false;
      bossLaserStateCache.active = false;
      sniperLaserRenderBuffer.length = 0;
      return;
    }

    // 念のための多層安全チェック（ファミリーモードに機械敵が混入しないことをフレームレベルで保証）
    if (
      currentAccessMode === 'family' &&
      currentStageId !== 'practice_abstract'
    ) {
      stopAndClearAll();
      return;
    }

    const safeDt = Math.min(Math.max(dt, 0), VR_COMBAT_CONSTANTS.MAX_DT_SEC);
    if (safeDt <= 0) return;

    const safeScale =
      typeof enemyTimeScale === 'number' && Number.isFinite(enemyTimeScale)
        ? Math.max(0.1, Math.min(2.0, enemyTimeScale))
        : 1.0;
    const aiDt = safeDt * safeScale;

    const safePvx = Number.isFinite(playerVx) ? playerVx : 0;
    const safePvz = Number.isFinite(playerVz) ? playerVz : 0;

    for (let i = 0; i < enemies.length; i += 1) {
      const e = enemies[i];
      if (
        currentAccessMode === 'family' &&
        e.kind !== 'hologram_target'
      ) {
        stopAndClearAll();
        return;
      }
      tryPromoteEnemyToGlb(e);
      updateEnemyAi(
        e,
        aiDt,
        lastKnownMissionTimeSec,
        playerX,
        playerY,
        playerZ,
        safePvx,
        safePvz,
      );
      updateEnemyVisual(e, lastKnownMissionTimeSec, aiDt);
      syncEnemySnapshotInPlace(e);
    }

    pruneFinishedDefeatedEnemies();
    rebuildActiveEnemiesCache();
    rebuildSniperLaserRenderBuffer();
    syncBossHudCache();
    syncWaveProgressCache();
  }

  function dispose(): void {
    if (isDisposed) return;
    isDisposed = true;
    stopAndClearAll();
    parentRoot.remove(root);

    for (let i = 0; i < geos.all.length; i += 1) {
      geos.all[i].dispose();
    }
    for (let i = 0; i < sharedMaterials.length; i += 1) {
      sharedMaterials[i].dispose();
    }
    sharedMaterials.length = 0;

    // 独自生成した CanvasTexture のみ破棄（共有 vrPbrTextures は破棄しない）
    for (let i = 0; i < mechTex.ownedTextures.length; i += 1) {
      mechTex.ownedTextures[i].dispose();
    }
  }

  return {
    root,
    setGlbOverrideFactory(
      factory: ((kind: VrEnemyKind) => THREE.Object3D | null) | null,
    ): void {
      glbOverrideFactory = factory;
    },
    startStageRun,
    advanceToNextWave,
    stopAndClearAll,
    enforceSafetyMode,
    getActiveEnemies(): readonly VrEnemySnapshot[] {
      return activeEnemiesCache;
    },
    getWaveProgress(): VrEnemyWaveProgress {
      return waveProgressCache;
    },
    setExternalDamageMultiplier,
    applyGlobalFlinch,
    getSniperLaserRenderItems,
    applyDamageToEnemy,
    applyBossArmorDamage,
    applyFlinchToEnemy,
    applyEnemyKnockbackAndFlash,
    applyAreaNova,
    applyAreaDamageAndFlinch,
    getBossHudState,
    getBossLaserRenderState,
    notifyReversalSucceeded,
    notifyTerminalActivated,
    update,
    dispose,
  };
}
