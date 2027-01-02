import * as THREE from 'three';
import { RENDER_CONFIG } from './config';
import { createWebGL2Renderer, type RendererBundle } from './renderer';
import { getGltfLoader, disposeLoaders } from './loaders';
import {
  CROWD_NPC_ROOT_NAME,
  CrowdNpcManager,
  type CrowdNpcCollisionResult,
} from './crowdNpcManager';
import type { CrowdVehicleThreat } from './crowdNpcLogic';
import {
  BUDDY_KACCHO_ROOT_NAME,
  BuddyManager,
} from './buddyManager';
import {
  createInitialBuddyStatusSnapshot,
  type BuddyActivityMode,
  type BuddyExternalDirective,
  type BuddyStatusSnapshot,
} from './buddyLogic';
import { InputManager } from '../input/inputManager';
import { loadPlayerModel, type LoadedPlayerModel } from '../player/playerModel';
import { PlayerWetnessController } from '../player/playerWetness';
import { PlayerOutfitAccessoriesController } from '../player/playerOutfitAccessories';
import { getPlayerOutfitDef } from '../player/playerOutfitCatalog';
import {
  PlayerController,
  type PlayerLocomotionState,
} from '../player/playerController';
import { ThirdPersonCamera } from '../camera/thirdPersonCamera';
import { CITY_METRICS, CollisionWorld } from '../world/collisionWorld';
import {
  createCityEnvironment,
  type EnvironmentStatus,
} from '../world/environment';
import {
  buildJapaneseCity,
  type CityBuildProgress,
} from '../world/cityBuilder';
import { StreetLightSystem } from '../world/streetLights';
import { PropImpactSystem } from '../world/propImpactSystem';
import { buildExpandedWorld } from '../world/expandedWorld';
import { buildJapaneseStreetProps } from '../world/japaneseProps';
import { buildG2GlbEnhancements } from '../world/g2GlbEnhancements';
import { buildG2bOptimizedGlbGrass } from '../world/vegetationSystem';
import { buildWestNewTown } from '../world/westNewTown';
import { buildEastJapanStreet } from '../world/eastJapanStreet';
import { createSharedPbrTextures } from '../world/sharedPbrTextures';
import {
  buildGroundDetails,
  type GroundDetailsHandle,
} from '../world/groundDetails';
import {
  buildLivingStreetProps,
  type LivingStreetPropsHandle,
} from '../world/livingStreetProps';
import {
  buildCityLotExteriors,
  type CityLotExteriorsHandle,
} from '../world/cityLotExteriors';
import {
  KONBINI_NORTH_METRICS,
  buildJapaneseLandmarks,
  type JapaneseLandmarksHandle,
  type KonbiniNorthUpdateResult,
} from '../world/japaneseLandmarks';
import { KONBINI_NORTH_CLERK_SPEC } from '../world/konbiniNorthConfig';
import {
  PLAYER_HOME_METRICS,
  buildPlayerHomeAndGarage,
  type HomeTvLiveContext,
  type PlayerHomeHandle,
  type PlayerHomeUpdateResult,
} from '../world/playerHomeBuilder';
import {
  CITY_TRAIN_STATION_SPEC,
  buildTrainStationInstance,
  disposeSharedTrainStationTemplate,
  type TrainStationHandle,
  type TrainStationUpdateCallbacks,
} from '../world/trainStationBuilder';
import {
  TAKESHIBA_ROOT_NAME,
  createTakeshibaAreaController,
  type CruiseEventAudioHooks,
  type TakeshibaAreaHandle,
  type TakeshibaNpcCollisionOut,
  type TakeshibaOceanAtmosphereInput,
  type TakeshibaTalkableNpcOut,
} from '../world/takeshibaAreaBuilder';
import {
  ISLAND_ROOT_NAME,
  createIslandAreaController,
  type IslandAreaHandle,
  type IslandNpcCollisionOut,
  type IslandTalkableNpcOut,
} from '../world/islandAreaBuilder';
import {
  ISLAND_ARRIVAL_SPAWN_POSE,
  ISLAND_BINOCULARS_SPEC,
  ISLAND_LIGHTHOUSE_LAYOUT,
  ISLAND_WATER_Y,
  clampIslandPlayerToSafeLand,
  sampleIslandGroundY,
  sampleIslandOceanWaveOffset,
  type IslandShoreClampResult,
} from '../world/islandAreaConfig';
import {
  findDebugWarpTargetSpec,
  parseDebugWarpFromQuery,
  type DebugWarpTargetId,
} from '../gameplay/debugWarpLogic';
import {
  BINOCULAR_DEFAULT_TPS_FOV_DEG,
  clampBinocularPitch,
  detectBinocularLandmark,
  formatBinocularCompass,
  getBinocularFovDeg,
  getBinocularPanScale,
  computeBinocularCameraPosition,
  wrapBinocularYaw,
  type BinocularDetectedLandmark,
  type BinocularZoomLevel,
} from '../gameplay/islandBinocularsLogic';
import {
  ISLAND_TREASURE_TOTAL_COUNT,
  buildIslandTreasureNpcHint,
  createDefaultIslandTreasureSave,
  discoverIslandTreasure,
  evaluateTreasureSensor,
  findNearbyInspectableTreasure,
  sanitizeIslandTreasureSave,
  type IslandTreasureSaveRecord,
  type TreasureSensorBand,
} from '../gameplay/islandTreasureLogic';
import {
  KUROSHIO_ACT3_SCROLL_CONTENT,
  KUROSHIO_CAPTAIN_WILL_CONTENT,
  KUROSHIO_NEWS_TICKER_TEXT,
  KUROSHIO_NIGHT_FACTOR_THRESHOLD,
  KUROSHIO_PROLOGUE_CONTENT,
  KUROSHIO_TOTAL_BUOYS,
  KUROSHIO_VAULT_SPEC,
  cloneKuroshioMysterySave,
  completeKuroshioAct2Binoculars,
  completeKuroshioAct3Bottle,
  completeKuroshioFinale,
  createDefaultKuroshioMysterySave,
  evaluateKuroshioBinocularsLockOn,
  evaluateKuroshioBuoyTouch,
  findNearbyKuroshioInteractable,
  findNearestUnclearedKuroshioBuoy,
  getKuroshioSeaMasterPassives,
  getKuroshioStageGuide,
  getKuroshioVaultInspectionMessage,
  inspectKuroshioForestStone,
  isKuroshioAct4BuoysActive,
  recordKuroshioClue,
  sanitizeKuroshioMysterySave,
  startKuroshioPrologue,
  toggleKuroshioWatercraftGoldSkin,
  type KuroshioBinocularLockMode,
  type KuroshioFragmentId,
  type KuroshioInteractableKind,
  type KuroshioMysterySaveRecord,
  type KuroshioStage,
} from '../gameplay/kuroshioMysteryLogic';
import {
  ISLAND_WATERCRAFT_DOCK_SPEC,
  WATERCRAFT_COURSES,
  createDefaultIslandWatercraftSave,
  createWatercraftSimState,
  finalizeWatercraftChallengeRun,
  isWatercraftChallengeCourseId,
  resetWatercraftForMode,
  resetWatercraftJumpState,
  sanitizeIslandWatercraftSave,
  stepWatercraftSimulation,
  type IslandWatercraftSaveRecord,
  type WatercraftAirBonusTier,
  type WatercraftControlInput,
  type WatercraftFinishOutcome,
  type WatercraftModeId,
  type WatercraftSharkAttackPhase,
  type WatercraftSharkGameOverInfo,
  type WatercraftSharkThreatStage,
  type WatercraftSimState,
  type WatercraftStepEvents,
} from '../gameplay/islandWatercraftLogic';
import {
  ISLAND_BBQ_GRILL_SPEC,
  ISLAND_FISHING_SHOP_SPEC,
  ISLAND_FISHING_SPOTS,
  KUROSHIO_SEALED_BOTTLE_ID,
  beginFishingAtSpot,
  buyFishingBait,
  buyFishingRod,
  claimFreeTrialIsomi,
  cloneFishingSave,
  cookCoolerFish,
  createDefaultIslandFishingSave,
  createFishingSimState,
  createNaburaState,
  donateFishToAquarium,
  evaluateCatchNovelty,
  findFishingBaitDef,
  findFishingSpotDef,
  recordAndStoreCatch,
  rentFishingRod,
  resetFishingToAim,
  resolveActiveFishingRodId,
  sanitizeIslandFishingSave,
  sellAllCoolerItems,
  sellCoolerItem,
  stepFishingSession,
  stepNaburaState,
  type FishingBaitId,
  type FishingCatchRevealInfo,
  type FishingFailReason,
  type FishingFoodBuffState,
  type FishingModalTab,
  type FishingNearbyKind,
  type FishingPhase,
  type FishingRodId,
  type FishingSimState,
  type FishingSpotId,
  type FishingStepEvents,
  type IslandFishingSaveRecord,
  type NaburaState,
} from '../gameplay/islandFishingLogic';
import { createTrainCabinViewController } from '../world/trainCabinView';
import type { HomeSeatId } from '../world/playerHomeLifeConfig';
import {
  loadGameSave,
  type CustomHornId,
  type CustomPaintId,
  type HomeSpawnPreference,
  type PlayerOutfitId,
} from '../systems/saveSystem';
import {
  CAMERA_SENSITIVITY_SPECS,
  QUALITY_PRESET_SPECS,
  loadGameSettings,
  sanitizeSettings,
  saveGameSettings,
  type GameSettingsV1,
} from '../systems/settingsSystem';
import {
  extractTitleSaveSummary,
  transitionAppScreenMode,
  type AppScreenMode,
  type TitleSaveSummary,
} from '../systems/titleState';
import { DogSystem } from '../world/dogSystem';
import {
  WildlifeSystem,
  type WildlifeTickResult,
} from '../world/wildlifeSystem';
import {
  DAY_DEFAULT_DIR_INTENSITY,
  DAY_DEFAULT_HEMI_INTENSITY,
  TimeOfDayController,
  type TimeOfDayMode,
} from '../world/timeOfDay';
import {
  WeatherController,
  type WeatherMode,
} from '../world/weather';
import {
  RainPuddleSystem,
  type PuddleSampleResult,
} from '../world/rainPuddles';
import {
  DRIVABLE_VEHICLES,
  VehicleController,
  VehicleDamageEffects,
  disposeSharedVehicleTemplates,
  isTwoWheeledVehicle,
  loadHeroVehicle,
  type BicycleRideState,
  type DriveSpeedMode,
  type LoadedHeroVehicle,
  type VehicleDamageState,
  type VehicleDamageTickResult,
  type VehicleGear,
  type VehicleType,
} from '../vehicle';
import {
  TRAFFIC_VEHICLE_CONFIGS,
  TrafficLightController,
  TrafficManager,
  type TrafficObstacle,
  type TrafficStatus,
} from '../traffic';
import {
  PEDESTRIAN_CONFIGS,
  PedestrianManager,
  type NearbyTalkableCitizenOut,
  type PedestrianHitCheckResult,
  type PedestrianStatus,
} from '../pedestrians';
import {
  CITIZEN_DIALOGUES,
  NpcDialogueSession,
  resolveCitizenSpeakerInfo,
  type NpcDialogueStatusSnapshot,
} from '../data/npcDialogues';
import {
  TAKESHIBA_DIALOGUES,
  resolveTakeshibaAreaLabel,
} from '../data/takeshibaDialogues';
import {
  getIslandDialoguesForTreasureState,
  resolveIslandAreaLabel,
} from '../data/islandDialogues';
import {
  buildKuroshioTvProgram,
  clampKuroshioTvSceneIndex,
  findNearbyWorldKuroshioBoard,
  getCityCitizenDialoguesForKuroshioState,
  getTakeshibaDialoguesForKuroshioState,
  stepKuroshioTvSceneIndex,
} from '../gameplay/kuroshioWorldReactionLogic';
import { createCityKuroshioNewsBoard } from '../world/kuroshioWorldDisplays';
import {
  VR_ARENA_PLACEMENT,
  VR_STAGE_CONFIG,
  createDefaultZeroFrontierSave,
  createInitialZeroFrontierStatus,
  type GuardianMathChallenge,
  type VrAccessMode,
  type VrCityReturnSnapshot,
  type VrDiverRank,
  type VrStageId,
  type VrSuitItemId,
  type VrWorldLinkNpcId,
  type VrZCardId,
  type ZeroFrontierStatusSnapshot,
} from '../vr/vrTypes';
import {
  createCityVrPromoBoard,
  type CityVrPromoBoardHandle,
} from '../vr/vrArenaFacility';
import { disposeSharedVrPbrTextures } from '../vr/vrPbrTextures';
import {
  createVrStageEnvironment,
  type VrStageEnvironmentHandle,
} from '../vr/vrStageEnvironment';
import { VR_CYBER_TAKESHIBA_THEME } from '../vr/vrCyberTakeshibaStage';
import { VrSessionManager } from '../vr/vrSessionManager';
import {
  createInitialVrCombatHudSnapshot,
  type VrCombatHudSnapshot,
  type VrCombatSePayload,
  type VrEvolutionId,
  type VrSuitEquipResult,
  type VrSuitPurchaseResult,
} from '../vr/vrCombatTypes';
import {
  computeSafeVrCameraDistance2D,
  getStageArenaDefinition,
  type VrCardEquipToggleResult,
  type VrCardIssueBulkResult,
  type VrCardIssueSingleResult,
  type VrShopBuyResult,
  type VrShopSellResult,
} from '../vr/vrCombatLogic';
import {
  buildTakeshibaVrRankDialogueEntries,
  buildZeroFrontierTvBroadcast,
} from '../vr/vrWorldLinkLogic';
import { VrCombatManager } from '../vr/vrCombatManager';
import {
  ArrestCinematicController,
  POLICE_CRUISER_GLB_URL,
  PoliceSystem,
  WANTED_LEVEL_LABELS,
  type ArrestCinematicStatusSnapshot,
  type PoliceArrestSequenceHandler,
  type PoliceAudioSnapshot,
  type PoliceStatusSnapshot,
} from '../police';
import type { MinimapSnapshot } from '../ui/Minimap';
import {
  SoundManager,
  type VehicleAudioFrame,
} from '../audio/soundManager';
import {
  BankSystem,
  CoinCollectibleSystem,
  HomeGarageSystem,
  KonbiniShopSystem,
  MissionLoopSystem,
  ParkPlaygroundPlaySystem,
  type BankStatusSnapshot,
  type BaysideCruiseStatusSnapshot,
  type KonbiniShopStatusSnapshot,
  SCENIC_DISCOVERY_REWARD_YEN,
  StreetLifeSystem,
  TIME_ATTACK_RETRY_POSE,
  TakeshibaCruiseSystem,
  TimeAttackSystem,
  TrainTransitSystem,
  VENDING_DRINK_PRICE_YEN,
  WalletSystem,
  findNearestSafeRoadPose,
  formatYen,
  getCustomPaintSpec,
  getHomeGimmickFromPrompt,
  isBusVehicle,
  type CoinStatusSnapshot,
  type HomeGarageActionContext,
  type HomeGarageStatusSnapshot,
  type KonbiniCheckoutOptions,
  type MissionLoopStatusSnapshot,
  type MissionLoopTickResult,
  type PlaygroundAudioCallbacks,
  type PlaygroundFrameInput,
  type PlaygroundStatusSnapshot,
  type StreetLifeStatusSnapshot,
  type TimeAttackStatusSnapshot,
  type TrainTransitStatusSnapshot,
  type WalletStatusSnapshot,
  type WorldAreaId,
} from '../gameplay';
import {
  TAKESHIBA_CRUISE_BOARDING_SPEC,
  type BaysideCruiseCourseId,
} from '../world/takeshibaBaysideConfig';
import type { PaymentPracticeCompletionPayload } from '../ui/paymentPractice';

export type ControlMode = 'foot' | 'vehicle';

export interface EngineStatus {
  isWebGL2: boolean;
  dpr: number;
  dracoReady: boolean;
  fps: number;
  controlMode: ControlMode;
  canEnterVehicle: boolean;
  canExitVehicle: boolean;
  activeVehicleName: string | null;
  activeVehicleType: VehicleType | null;
  activeVehicleDamageImmune: boolean;
  nearbyVehicleName: string | null;
  vehicleSpeedKmh: number;
  vehicleGear: VehicleGear;
  vehicleSpeedMode: DriveSpeedMode;
  vehicleSpeedLimitKmh: number;
  vehicleHp: number;
  vehicleDamageState: VehicleDamageState;
  vehicleBurnRemainingSec: number;
  ejectDamageFlashTimeMs: number;
  vehicleAlertMessage: string | null;
  vehicleAlertTone: 'danger' | 'info' | 'success';
  playerLoaded: boolean;
  playerError: string | null;
  playerHeight: number;
  jointCount: number;
  playerState: PlayerLocomotionState;
  animationName: string;
  speed: number;
  position: { x: number; y: number; z: number };
  cityLoadedCount: number;
  cityTotalCount: number;
  cityFailedCount: number;
  colliderCount: number;
  envStatus: EnvironmentStatus;
  heroVehicleLoaded: boolean;
  heroVehicleError: string | null;
  heroVehicleWheels: number;
  drivableVehicleCount: number;
  drivableVehicleTotal: number;
  trafficLoadedCount: number;
  trafficTotalCount: number;
  pedestrianLoadedCount: number;
  pedestrianActivePoolCount: number;
  pedestrianTotalCount: number;
  dogLoadedCount: number;
  dogTotalCount: number;
  skyBirdCount: number;
  pigeonCount: number;
  trafficLightLabel: string;
  audioMuted: boolean;
  audioUnlocked: boolean;
  timeOfDay: TimeOfDayMode;
  weather: WeatherMode;
  coins: CoinStatusSnapshot;
  timeAttack: TimeAttackStatusSnapshot;
  wallet: WalletStatusSnapshot;
  police: PoliceStatusSnapshot;
  policeAlertMessage: string | null;
  policeAlertTone: 'wanted' | 'arrest' | 'escape' | 'info';
  arrestCinematic: ArrestCinematicStatusSnapshot;
  streetLife: StreetLifeStatusSnapshot;
  playground: PlaygroundStatusSnapshot;
  homeGarage: HomeGarageStatusSnapshot;
  missionLoop: MissionLoopStatusSnapshot;
  /** PHASE 5-UI1: 画面モード・セッション状態・独立設定・タイトルセーブ概要 */
  appScreenMode: AppScreenMode;
  hasActiveSession: boolean;
  settings: GameSettingsV1;
  titleSaveSummary: TitleSaveSummary;
  /** PHASE 5-NPC3a: 一般市民NPC近接会話プロンプト＆会話状態 */
  npcDialogue: NpcDialogueStatusSnapshot;
  /** PHASE 5-ATM1: 北通りコンビニ店内 ATM 近接・口座残高・取引履歴状態 */
  bank: BankStatusSnapshot;
  /** PHASE 5-KONBINI2: 北通りコンビニ レジ買い物・所持アイテム・ブースト状態 */
  konbiniShop: KonbiniShopStatusSnapshot;
  /** PHASE 6-TRAIN1a: 駅券売機・電車乗車・竹芝エリア往復状態 */
  trainTransit: TrainTransitStatusSnapshot;
  /** PHASE 6-BAYSIDE2: 竹芝ベイサイド 東京湾遊覧船クルーズ状態 */
  baysideCruise: BaysideCruiseStatusSnapshot;
  /** PHASE 6-ISLAND1b: しおかぜじま 宝探し・センサー・図鑑・双眼鏡状態 */
  islandPlay: IslandPlayStatusSnapshot;
  /** PHASE 6-BUDDY1: 近未来AI相棒ドローン「カッチョ」状態＆吹き出し */
  buddy: BuddyStatusSnapshot;
  /** PHASE 7-ZF1: ZERO FRONTIER VRアリーナ＆独立VR試験室状態 */
  zeroFrontier: ZeroFrontierStatusSnapshot;
  /** PHASE 7-ZF2: ZERO FRONTIER VR戦闘＆iPad専用バトルHUD状態 */
  vrCombat: VrCombatHudSnapshot;
  /** PR #10B: 開いている特別連動 NPC エンカウンターモーダル ID */
  activeWorldLinkNpcId: VrWorldLinkNpcId | null;
}

export interface IslandDiscoveryCardSnapshot {
  id: string;
  icon: string;
  name: string;
  spotLabel: string;
  description: string;
  rewardYen: number;
  completionBonusYen: number;
  justCompletedAll: boolean;
  isGrandPrize: boolean;
}

export interface IslandWatercraftStatusSnapshot {
  nearbyDock: boolean;
  menuOpen: boolean;
  riding: boolean;
  mode: WatercraftModeId;
  courseTitle: string;
  isChallenge: boolean;
  elapsedMs: number;
  currentRingIndex: number;
  totalRings: number;
  combo: number;
  maxCombo: number;
  speedKmh: number;
  boostGauge: number;
  isBoosting: boolean;
  isDrifting: boolean;
  sharkWarningLevel: number;
  sharkThreatStage: WatercraftSharkThreatStage;
  sharkAttackGauge: number;
  sharkAttackPhase: WatercraftSharkAttackPhase;
  sharkGameOver: WatercraftSharkGameOverInfo | null;
  nearDockReturn: boolean;
  isAirborne: boolean;
  jumpHeightMeters: number;
  airBonusTier: WatercraftAirBonusTier;
  airBonusLabel: string;
  airBonusBoostGain: number;
  airBonusAirTimeSec: number;
  nextRingIsAerial: boolean;
  result: WatercraftFinishOutcome | null;
  records: IslandWatercraftSaveRecord;
}

export interface IslandFishingStatusSnapshot {
  nearbyKind: FishingNearbyKind;
  nearbySpotId: FishingSpotId | null;
  nearbySpotLabel: string;
  active: boolean;
  spotId: FishingSpotId;
  spotLabel: string;
  phase: FishingPhase;
  aimYawOffset: number;
  castPower01: number;
  naburaActive: boolean;
  naburaSpotId: FishingSpotId;
  naburaSpotLabel: string;
  naburaDirectHit: boolean;
  biteTimerRatio: number;
  fishDistanceM: number;
  fishMaxDistanceM: number;
  lineTension: number;
  isThrashing: boolean;
  isKuroshioBottleHooked: boolean;
  sharkThrillActive: boolean;
  catchReveal: FishingCatchRevealInfo | null;
  failReason: FishingFailReason;
  metalJigLost: boolean;
  modalTab: FishingModalTab;
  equippedRodId: FishingRodId | null;
  sessionRentalRodId: 'rental_family' | 'trial_bamboo' | null;
  equippedBaitId: FishingBaitId;
  save: IslandFishingSaveRecord;
  foodBuff: FishingFoodBuffState | null;
}

export interface IslandKuroshioEventModalSnapshot {
  kind:
    | 'prologue'
    | 'forest_stone_hint'
    | 'act1_decoded'
    | 'act2_decoded'
    | 'act3_decoded'
    | 'act4_decoded'
    | 'cove_vault_status'
    | 'captain_will'
    | 'home_display';
  badge: string;
  title: string;
  subtitle: string;
  bodyLines: string[];
  cipherTitle?: string;
  cipherLines?: string[];
  fragmentId?: KuroshioFragmentId;
  openNotebookHint?: boolean;
  primaryActionLabel?: string;
  nextAction?: 'open_newspaper';
}

export interface IslandKuroshioBinocularLockSnapshot {
  mode: KuroshioBinocularLockMode;
  progress01: number;
  badgeLabel: string;
  message: string;
  subMessage: string;
}

export interface IslandKuroshioStatusSnapshot {
  stage: KuroshioStage;
  discoveredClueIds: string[];
  foundFragments: KuroshioFragmentId[];
  clearedBuoyIds: string[];
  compassUnlocked: boolean;
  watercraftGoldSkin: boolean;
  completedAtIso: string | null;
  act4BuoysActive: boolean;
  nearestBuoyDistMeters: number | null;
  notebookOpen: boolean;
  puzzleOpen: boolean;
  unlockCinematicActive: boolean;
  newspaperOpen: boolean;
  newspaperAnimateSpin: boolean;
  newsTickerText: string | null;
  tvNewsOpen: boolean;
  tvNewsSceneIndex: number;
  eventModal: IslandKuroshioEventModalSnapshot | null;
  nearbyKind: KuroshioInteractableKind;
  nearbyLabel: string;
  nearbyVerb: string;
  binocularLock: IslandKuroshioBinocularLockSnapshot;
  toastMessage: string | null;
}

export interface IslandPlayStatusSnapshot {
  discoveredIds: string[];
  discoveredCount: number;
  totalCount: number;
  completionBonusClaimed: boolean;
  sensorEnabled: boolean;
  sensorBand: TreasureSensorBand;
  sensorDistanceMeters: number | null;
  sensorLabel: string;
  nearbyTreasureId: string | null;
  nearbyTreasureName: string;
  nearbyTreasureVerb: string;
  bookOpen: boolean;
  discoveryCard: IslandDiscoveryCardSnapshot | null;
  nearbyBinoculars: boolean;
  binocularsActive: boolean;
  binocularsZoom: BinocularZoomLevel;
  binocularsHeadingDeg: number;
  binocularsCardinal: string;
  binocularsLandmark: BinocularDetectedLandmark | null;
  watercraft: IslandWatercraftStatusSnapshot;
  fishing: IslandFishingStatusSnapshot;
  kuroshio: IslandKuroshioStatusSnapshot;
}

export interface GameEngineHandle {
  /** PHASE 5-UI1: タイトル・ポーズ・設定制御 API */
  startContinueGame: () => void;
  startNewGame: () => void;
  openPauseMenu: () => void;
  resumeFromPause: () => void;
  returnToTitle: () => void;
  updateSettings: (patch: Partial<Omit<GameSettingsV1, 'version'>>) => void;
  /** PHASE 5-NPC3a: 一般市民NPC会話制御 API */
  triggerNpcTalk: () => void;
  advanceNpcDialogue: () => void;
  selectNpcDialogueChoice: (choiceIndex: number) => void;
  closeNpcDialogue: () => void;
  /** PHASE 5-ATM1: 銀行ATMモーダル＆預入・引出 API */
  triggerAtmInteract: () => void;
  closeAtmModal: () => void;
  depositToBank: (amount: number) => void;
  withdrawFromBank: (amount: number) => void;
  /** PHASE 5-KONBINI2 / 5-KONBINI3a / 5-KONBINI3b: コンビニ棚・買い物カゴ・レジ精算（計算練習モード対応）＆もちもの使用 API */
  triggerKonbiniShelfInteract: () => void;
  triggerKonbiniShopInteract: () => void;
  closeKonbiniShopModal: () => void;
  addKonbiniBasketItem: (itemId: string) => void;
  removeKonbiniBasketItem: (itemId: string) => void;
  checkoutKonbiniBasket: (options?: KonbiniCheckoutOptions) => void;
  playPaymentPracticeSe: (kind: 'tap' | 'correct' | 'hint') => void;
  buyKonbiniItem: (itemId: string) => void;
  useKonbiniItem: (itemId: string) => void;
  /** PHASE 6-TRAIN1a: 駅券売機＆電車乗車 API */
  triggerTrainInteract: () => void;
  closeTrainTicketModal: () => void;
  purchaseTrainTicketDirect: () => void;
  purchaseTrainTicketWithPractice: (
    payload: PaymentPracticeCompletionPayload,
  ) => void;
  issueFreeReturnTrainTicket: () => void;
  skipTrainCabinRide: () => void;
  /** PHASE 6-BAYSIDE2 / 6-BAYSIDE-OCEAN1: 竹芝 遊覧船2大イベントクルーズ API */
  triggerCruiseInteract: () => void;
  closeCruiseTicketModal: () => void;
  selectCruiseCourse: (courseId: BaysideCruiseCourseId) => void;
  purchaseCruiseTicketDirect: (courseId?: BaysideCruiseCourseId) => void;
  purchaseCruiseTicketWithPractice: (
    payload: PaymentPracticeCompletionPayload,
    courseId?: BaysideCruiseCourseId,
  ) => void;
  captureCruisePhoto: () => void;
  dismissCruiseResultBanner: () => void;
  toggleCruiseCameraMode: () => void;
  returnCruiseToPort: () => void;
  issueFreeIslandReturnTicket: () => void;
  skipSeaVoyage: () => void;
  /** PHASE 6-ISLAND1b: しおかぜじま 宝探し・図鑑・灯台双眼鏡 API */
  toggleIslandTreasureSensor: () => void;
  openIslandTreasureBook: () => void;
  closeIslandTreasureBook: () => void;
  dismissIslandTreasureCard: () => void;
  inspectNearbyIslandTreasure: () => void;
  enterIslandBinoculars: () => void;
  exitIslandBinoculars: () => void;
  setIslandBinocularsZoom: (zoom: BinocularZoomLevel) => void;
  panIslandBinoculars: (deltaYawRad: number, deltaPitchRad: number) => void;
  /** PHASE 6-ISLAND2a: しおかぜじま 水上バイク＆3コース海上リングチャレンジ API */
  openIslandWatercraftMenu: () => void;
  closeIslandWatercraftMenu: () => void;
  startIslandWatercraftMode: (mode: WatercraftModeId) => void;
  returnIslandWatercraftToPier: () => void;
  /** PHASE 6-ISLAND2b: しおかぜじま 本格うみづりシステム API */
  openIslandFishingModal: (tab: Exclude<FishingModalTab, 'none'>) => void;
  closeIslandFishingModal: () => void;
  startIslandFishingAtNearbySpot: () => void;
  exitIslandFishing: () => void;
  setIslandFishingAimInput: (dir: -1 | 0 | 1) => void;
  setIslandFishingActionHeld: (held: boolean) => void;
  triggerIslandFishingActionTap: () => void;
  fishingRentRod: () => void;
  fishingBuyRod: (rodId: FishingRodId) => void;
  fishingEquipRod: (rodId: FishingRodId) => void;
  fishingBuyBait: (baitId: FishingBaitId) => void;
  fishingEquipBait: (baitId: FishingBaitId) => void;
  fishingClaimFreeBait: () => void;
  fishingKeepCatch: () => void;
  fishingReleaseCatch: () => void;
  fishingCastAgain: () => void;
  fishingSellCoolerItem: (uid: string) => void;
  fishingSellAllCooler: () => void;
  fishingDonateToAquarium: (uid: string) => void;
  fishingCookCoolerFish: (uid: string) => void;
  /** PHASE 6-ISLAND3a / 3c: 大型歴史ミステリー『消えた黒潮号と、しおかぜじまの真実』 API */
  openKuroshioNotebook: () => void;
  closeKuroshioNotebook: () => void;
  dismissKuroshioEventModal: (openNotebookAfter?: boolean) => void;
  interactNearbyKuroshioObject: () => void;
  closeKuroshioVaultPuzzle: () => void;
  playKuroshioPuzzleSe: (kind: 'tap' | 'wrong' | 'solve') => void;
  completeKuroshioVaultPuzzle: () => void;
  openKuroshioNewspaper: (fromDiscovery?: boolean) => void;
  closeKuroshioNewspaper: () => void;
  openKuroshioCaptainWill: () => void;
  closeKuroshioTvNews: () => void;
  stepKuroshioTvNewsScene: (delta: -1 | 1) => void;
  setKuroshioTvNewsScene: (index: number) => void;
  cycleHomeTvChannelFromModal: () => void;
  toggleKuroshioWatercraftGoldSkin: () => void;
  compassFastTravelToArea: (area: WorldAreaId) => void;
  /** PHASE 6-ISLAND2a-4: 開発・実機確認用エリアワープ API（所持金・セーブ非破壊） */
  debugWarpToTarget: (targetId: DebugWarpTargetId) => void;
  /** PHASE 6-BUDDY1: 近未来AI相棒ドローン「カッチョ」ふれあい＆設定＆将来支援フック API */
  triggerBuddyPet: () => void;
  triggerBuddyTalk: () => void;
  setBuddyEnabled: (enabled: boolean) => void;
  setBuddyExternalDirective: (directive: BuddyExternalDirective | null) => void;
  /** PHASE 7-ZF1: ZERO FRONTIER VRアリーナ受付・保護者確認・独立VR試験室制御 API */
  openVrLobby: () => void;
  closeVrLobby: () => void;
  startVrStage: (stageId: VrStageId) => void;
  setVrAccessMode: (mode: VrAccessMode) => void;
  openVrGuardianModal: (targetMode: VrAccessMode) => void;
  cancelVrGuardianModal: () => void;
  submitVrGuardianAnswer: (answer: number) => { passed: boolean; message: string };
  getVrGuardianChallenge: () => GuardianMathChallenge | null;
  activateVrTerminal: () => void;
  toggleVrStagePause: () => void;
  restartVrStage: () => void;
  abortVrStage: () => void;
  returnVrToLobby: () => void;
  exitVrToCity: () => void;
  dismissVrBanner: () => void;
  /** PHASE 7-ZF2: ZERO FRONTIER VR戦闘アクション＆低刺激モード操作 API */
  setVrCombatMoveInput: (x: number, y: number) => void;
  setVrCombatPulseFireHeld: (held: boolean) => void;
  triggerVrCombatDodge: () => void;
  triggerVrCombatZeroNova: () => void;
  toggleVrCombatLowStimulus: () => void;
  /** UPGRADE-ZF1: ZERO FRONTIER 世界観ブリーフィング＆0〜1分実践チュートリアル操作 API */
  openVrBriefing: () => void;
  closeVrBriefing: () => void;
  setVrStartWithTutorial: (enabled: boolean) => void;
  skipVrTutorial: () => void;
  startVrMainBattleFromTutorial: () => void;
  skipVrDiveComms: () => void;
  skipVrVsCard: () => void;
  selectVrCombatEvolution: (id: VrEvolutionId) => void;
  /** PR #7: ストーリー導入シアター操作 API */
  openVrStoryTheater: (stageId: VrStageId) => void;
  completeVrStoryTheater: (skipped: boolean) => void;
  closeVrStoryTheater: () => void;
  /** UPGRADE-ZF3: Z-カード発行機・カードショップ（円売買）・Z-カード装備・オンデマンドロビーSE API */
  issueVrSingleCard: (dropId: string) => VrCardIssueSingleResult | null;
  issueVrBulkNrCards: () => VrCardIssueBulkResult | null;
  buyVrCardWithYen: (cardId: VrZCardId) => VrShopBuyResult | null;
  sellVrCardForYen: (cardId: VrZCardId) => VrShopSellResult | null;
  toggleEquipVrCard: (cardId: VrZCardId) => VrCardEquipToggleResult | null;
  /** PR #10A: VRスーツ・カスタマイズ装備＆ZC購入 API */
  equipVrSuitItem: (itemId: VrSuitItemId) => VrSuitEquipResult | null;
  purchaseVrSuitItem: (itemId: VrSuitItemId) => VrSuitPurchaseResult | null;
  closeWorldLinkNpcModal: () => void;
  claimOffBlazeReward: () => {
    readonly ok: boolean;
    readonly itemId: VrSuitItemId | null;
    readonly messageJa: string;
  } | null;
  purchaseHiddenBrokerSuitItem: (itemId: VrSuitItemId) => {
    readonly ok: boolean;
    readonly reason: string;
    readonly itemId: VrSuitItemId;
    readonly yenSpent: number;
    readonly messageJa: string;
  } | null;
  playVrLobbySe: (event: VrCombatSePayload) => void;
  setTouchMove: (x: number, y: number) => void;
  addLookDelta: (dx: number, dy: number) => void;
  setTouchSprint: (active: boolean) => void;
  triggerJump: () => void;
  triggerInteract: () => void;
  triggerStreetInteract: () => void;
  triggerPlaygroundInteract: () => void;
  setTouchPlaygroundAction: (active: boolean) => void;
  /** PHASE 5-HOME1 / HOME-12: 主人公の自宅ベッド＆マイガレージ＆クローゼット着替え操作 API */
  triggerHomeGarageInteract: () => void;
  closeHomeGarageModal: () => void;
  selectPlayerOutfit: (outfitId: PlayerOutfitId) => void;
  previewPlayerOutfit: (outfitId: PlayerOutfitId | null) => void;
  restAtHomeBed: (mode: TimeOfDayMode, label: string) => void;
  saveGameAtHome: () => void;
  setHomeSpawnPreference: (pref: HomeSpawnPreference) => void;
  resetHomeSaveData: () => void;
  storeGarageVehicleInSlot: (slotIndex: number | null) => void;
  activateGarageSlot: (slotIndex: number) => void;
  clearGarageSlot: (slotIndex: number) => void;
  teleportToHome: () => void;
  /** PHASE 5-LOOP1: 統合ミッション＆アンロック・カスタムペイント・マイカー呼び出し API */
  openMissionModal: () => void;
  closeMissionModal: () => void;
  toggleMissionModal: () => void;
  startDeliveryMission: (missionId: string) => void;
  startBusMission: (missionId: string) => void;
  startTimeAttackFromMission: () => void;
  abortActiveMission: () => void;
  selectOrPurchasePaint: (paintId: CustomPaintId) => void;
  previewCustomPaint: (paintId: CustomPaintId | null) => void;
  selectOrPurchaseHorn: (hornId: CustomHornId) => void;
  previewCustomHorn: (hornId: CustomHornId) => void;
  purchaseCarDeliveryPerk: () => void;
  callMyGarageCar: () => void;
  triggerBicycleBell: () => void;
  triggerHorn: () => void;
  setTouchVehicleSteer: (steer: number) => void;
  setTouchVehicleThrottle: (throttle: number) => void;
  setTouchVehicleBrake: (brake: number) => void;
  cycleVehicleSpeedMode: () => DriveSpeedMode | null;
  cycleTimeOfDay: () => TimeOfDayMode;
  cycleWeather: () => WeatherMode;
  respawnCoins: () => void;
  abortTimeAttack: () => void;
  retryTimeAttack: () => void;
  dismissTimeAttackResult: () => void;
  recoverActiveVehicle: () => boolean;
  /** PHASE 5-C2 接続口: 確保成立時の連行シネマティック演出ハンドラ登録 */
  setPoliceArrestSequenceHandler: (
    handler: PoliceArrestSequenceHandler | null,
  ) => void;
  /** PHASE 5-C2 接続口: 連行シネマティック完了後の手配解除＆パトカー撤収 */
  completePoliceArrestResolution: () => void;
  /** PHASE 5-C2: 罰金リザルト画面からタップ／キーで即座に街復帰へ進む */
  continueArrestResult: () => void;
  getMinimapSnapshot: (out: MinimapSnapshot) => void;
  /** PHASE 6-MAP1: 詳細全体マップ表示中の移動/インタラクト入力抑止 */
  setFullMapOpen: (open: boolean) => void;
  unlockAudio: () => void;
  toggleAudioMute: () => boolean;
  dispose: () => void;
}

/**
 * 1-D / 1-E / 2-B / 2-C: WebGL2 基盤 + プレイヤー操作 + 160m四方の日本の街区
 * + Poly Haven 1K PBR・HDRI 環境 + カメラ遮蔽回避 + 複数運転可能車両（Innova / Porsche 911 Turbo）
 */
export function startGameEngine(
  canvas: HTMLCanvasElement,
  onStatusUpdate: (status: EngineStatus) => void,
): GameEngineHandle {
  const rendererBundle: RendererBundle = createWebGL2Renderer(canvas);
  const { renderer, isWebGL2 } = rendererBundle;
  let currentDpr = rendererBundle.dpr;

  // DRACOLoader 初期化確認
  const gltfLoader = getGltfLoader();
  const dracoReady = Boolean(gltfLoader);

  const scene = new THREE.Scene();

  const camera = new THREE.PerspectiveCamera(
    55,
    window.innerWidth / window.innerHeight,
    0.1,
    2800,
  );
  const tpsCamera = new ThirdPersonCamera(camera, {
    initialDistance: 4.2,
    initialPitch: 0.24,
    targetHeight: 1.42,
  });

  // 1-E / 5-WTH1 / FIX-LIGHTING-TONE: 軽量ライティング (M1 iPad Air 最適化: シャドウマップ 1024px、SSR/SSAO/DoF 無効)
  const hemiLight = new THREE.HemisphereLight(
    0xb6deff,
    0x8a929c,
    DAY_DEFAULT_HEMI_INTENSITY,
  );
  scene.add(hemiLight);

  const dirLight = new THREE.DirectionalLight(
    0xfff7e8,
    DAY_DEFAULT_DIR_INTENSITY,
  );
  dirLight.position.set(26, 26, 16);
  dirLight.castShadow = true;
  dirLight.shadow.mapSize.set(
    RENDER_CONFIG.shadowMapSize,
    RENDER_CONFIG.shadowMapSize,
  );
  dirLight.shadow.bias = -0.0005;
  dirLight.shadow.normalBias = 0.025;
  dirLight.shadow.camera.near = 1;
  dirLight.shadow.camera.far = 90;
  const shadowExtent = 24;
  dirLight.shadow.camera.left = -shadowExtent;
  dirLight.shadow.camera.right = shadowExtent;
  dirLight.shadow.camera.top = shadowExtent;
  dirLight.shadow.camera.bottom = -shadowExtent;
  scene.add(dirLight);
  scene.add(dirLight.target);

  // 1-D / 5-G3a: 衝突判定ワールド (既存360m拡張街区 + 西側新都心エリア全域 + OBB/地面高さ)
  const collisionWorld = new CollisionWorld(
    CITY_METRICS.worldHalfExtent,
    CITY_METRICS.worldBounds,
  );
  // PHASE 6-TRAIN1a / 6-ISLAND1a / PHASE 7-ZF1 / PHASE 7-ZF2: 隔離ワールド・VR コントローラ参照（emitStatus より上で宣言し TDZ を完全防止）
  let takeshibaArea: TakeshibaAreaHandle | null = null;
  let islandArea: IslandAreaHandle | null = null;
  let vrStageEnv: VrStageEnvironmentHandle | null = null;
  let vrVisualsIsolated = false;
  let applyVrStageLightingImmediate:
    | ((options?: { rebuildEnv?: boolean }) => void)
    | null = null;
  let vrSessionManager: VrSessionManager | null = null;
  let vrCombatManager: VrCombatManager | null = null;
  let vrCombatFovOffsetDeg = 0;
  let vrCamSafeDistBlend = -1;
  let lastSyncedVrDiverRank: VrDiverRank | null = null;
  const syncVrConciergeDiverRank = (force = false): void => {
    if (!vrSessionManager || !takeshibaArea) return;
    const rank = vrSessionManager.getStatusSnapshot().diverProfile.diverRank;
    if (!force && rank === lastSyncedVrDiverRank) return;
    lastSyncedVrDiverRank = rank;
    takeshibaArea.setVrDiverRank(rank);
  };
  const SAFE_GAMEPLAY_CAMERA_MIN_FOV_DEG = 45;
  const SAFE_GAMEPLAY_CAMERA_MAX_FOV_DEG = 78;
  const clampGameplayCameraFov = (targetFovDeg: number): number => {
    if (!Number.isFinite(targetFovDeg)) {
      return BINOCULAR_DEFAULT_TPS_FOV_DEG;
    }
    return Math.max(
      SAFE_GAMEPLAY_CAMERA_MIN_FOV_DEG,
      Math.min(SAFE_GAMEPLAY_CAMERA_MAX_FOV_DEG, targetFovDeg),
    );
  };
  const resetGameplayCameraFovAndZoom = (resetDistance = true): void => {
    vrCombatFovOffsetDeg = 0;
    if (resetDistance) {
      tpsCamera.resetZoomAndDistance();
    }
    camera.fov = BINOCULAR_DEFAULT_TPS_FOV_DEG;
    camera.updateProjectionMatrix();
  };
  const resetViewportScrollSafe = (): void => {
    if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
      window.scrollTo(0, 0);
    }
  };
  const vrPlayerPoseScratch = { x: 0, y: 0, z: 0, yaw: 0 };
  const vrKacchoTargetPosScratch = { x: 0, y: 0, z: 0 };
  const vrKacchoLookAtScratch = { x: 0, y: 0, z: 0 };
  const vrKacchoDirectiveScratch: BuddyExternalDirective = {
    overrideEmotion: null,
    lookAtTarget: null,
    suppressChatter: true,
    overrideTargetPos: null,
  };
  let cityVrPromoBoard: CityVrPromoBoardHandle | null = null;
  let activeWorldArea: WorldAreaId = 'city';
  let fullMapOpen = false;
  const getActiveCollisionWorld = (): CollisionWorld => {
    if (vrSessionManager?.isVrActive() && vrStageEnv) {
      return vrStageEnv.collisionWorld;
    }
    if (activeWorldArea === 'takeshiba' && takeshibaArea) {
      return takeshibaArea.collisionWorld;
    }
    if (activeWorldArea === 'island' && islandArea) {
      return islandArea.collisionWorld;
    }
    return collisionWorld;
  };

  // 2-C: 徒歩・運転共通のカメラ遮蔽回避レイキャストを接続
  tpsCamera.setOcclusionRaycast(
    (ox, oy, oz, dx, dy, dz, maxDistance, ignoreId) =>
      getActiveCollisionWorld().raycastCameraOcclusion(
        ox,
        oy,
        oz,
        dx,
        dy,
        dz,
        maxDistance,
        ignoreId,
      ),
  );

  let isDisposed = false;
  let controlMode: ControlMode = 'foot';
  let loadedPlayer: LoadedPlayerModel | null = null;
  let playerController: PlayerController | null = null;
  let playerWetnessController: PlayerWetnessController | null = null;
  let playerOutfitAccessories: PlayerOutfitAccessoriesController | null = null;
  let playerError: string | null = null;
  let homeSeatCameraBaseYaw = 0;
  let homeSeatElapsedSec = 0;
  let homeShowerCameraBaseYaw = 0;
  let homeShowerElapsedSec = 0;

  const applyPlayerOutfitVisual = (outfitId: PlayerOutfitId): void => {
    const def = getPlayerOutfitDef(outfitId);
    playerWetnessController?.setOutfitColors(def);
    playerOutfitAccessories?.applyOutfit(def);
  };

  const loadedVehicles: LoadedHeroVehicle[] = [];
  const vehicleControllers: VehicleController[] = [];
  let activeVehicle: VehicleController | null = null;
  let nearbyVehicle: VehicleController | null = null;
  let heroVehicleError: string | null = null;
  let canEnterVehicle = false;
  let canExitVehicle = false;
  const playerPos = new THREE.Vector3(0, 0, 0);
  const focusPos = new THREE.Vector3(0, 0, 0);

  let cityProgress: CityBuildProgress = {
    loadedCount: 0,
    totalCount: 0,
    failedCount: 0,
    colliderCount: 0,
  };
  let envStatus: EnvironmentStatus = {
    asphalt: 'procedural',
    pavement: 'procedural',
    sky: 'procedural',
  };
  let trafficStatus: TrafficStatus = {
    loadedCount: 0,
    totalCount: TRAFFIC_VEHICLE_CONFIGS.length,
    failedCount: 0,
  };
  let pedestrianStatus: PedestrianStatus = {
    loadedCount: 0,
    activePoolCount: 0,
    totalCount: PEDESTRIAN_CONFIGS.length,
    failed: false,
  };
  const drivableObstaclesPool: TrafficObstacle[] = [];
  const drivableObstacles: TrafficObstacle[] = [];
  const pedestrianObstacles: TrafficObstacle[] = [];
  const allVehicleObstacles: TrafficObstacle[] = [];
  const tempVehiclePos = new THREE.Vector3();

  // PHASE 5-G4a / 5-G4c: 3エリア横断共有 PBR テクスチャパック（建築/地面/道路標示＋亜鉛メッキ鋼/ガードレール波型PBR）
  const maxAnisotropy = renderer.capabilities.getMaxAnisotropy();
  const sharedPbr = createSharedPbrTextures(maxAnisotropy);

  // PHASE 6-IMPACT1: 車両衝突時の街具傾き・倒壊＆45秒後自動復元システム（毎フレーム通常走査 0）
  let impactDamageEffects: VehicleDamageEffects | null = null;
  let impactSoundManager: SoundManager | null = null;
  let impactPedestrianManager: PedestrianManager | null = null;
  let impactWildlifeSystem: WildlifeSystem | null = null;
  const propImpactSystem = new PropImpactSystem(collisionWorld, {
    onPropKnockedDown: (ev) => {
      const groundY = Math.max(
        0,
        collisionWorld.getGroundHeight(ev.contactX, ev.contactZ),
      );
      impactDamageEffects?.emitPropImpactEffects(
        ev.contactX,
        ev.contactY,
        ev.contactZ,
        groundY,
        ev.fallDirX,
        ev.fallDirZ,
        ev.intensity01,
        ev.category,
      );
      impactSoundManager?.playVehicleImpact(
        Math.max(5.5, ev.normalSpeedMs),
        Math.max(0.65, ev.incidence),
        Math.max(3.0, ev.intensity01 * 14),
      );
      tpsCamera.addShake(0.06 + ev.intensity01 * 0.28, 7.2);
      impactPedestrianManager?.notifyDisturbance(
        ev.contactX,
        ev.contactZ,
        12.0,
      );
      if (
        (impactWildlifeSystem?.triggerDisturbance(
          ev.contactX,
          ev.contactZ,
          16.0,
        ) ?? 0) > 0
      ) {
        impactSoundManager?.playPigeonFlush();
      }
    },
  });

  // 3-B / 5-G4c: 日本式交差点信号機（4隅設置・青/黄/赤サイクル制御・LEDドット＆人型ピクト＆交差点名プレート）
  const trafficLights = new TrafficLightController(
    scene,
    collisionWorld,
    sharedPbr,
    propImpactSystem,
  );

  // 3-G / 5-G4c: 街灯システム（計38基統合 InstancedMesh 4DC ＋ 中央交差点代表光源1基、castShadow=false）
  const streetLights = new StreetLightSystem(
    scene,
    collisionWorld,
    sharedPbr,
    propImpactSystem,
  );

  // 4-B: ゴールドコイン収集システム（38枚・InstancedMesh 2ドローコール）& タイムアタックシステム（8ゲート）
  const coinSystem = new CoinCollectibleSystem(scene, collisionWorld);
  const timeAttackSystem = new TimeAttackSystem(scene);

  // 5-C1 / 5-C2: 所持金システム（コイン収集＆逮捕罰金連動、localStorage 永続化）＆警察追跡・連行シネマティック状態
  const walletSystem = new WalletSystem(coinSystem.getStatus().totalCollected);
  // 5-F2: 街歩き寄り道要素（自販機バフ・ベンチ休憩・景観スポット発見）・犬AI・空の鳥＆公園ハト
  const streetLifeSystem = new StreetLifeSystem();
  // 5-F3c-2: さくら中央公園の遊具操作アクションシステム（ブランコ・すべり台2種・スプリング木馬3基）
  const playgroundPlaySystem = new ParkPlaygroundPlaySystem();
  // 5-HOME1: 主人公の自宅（ベッド休憩＆ローカルセーブ）＆マイガレージ（愛車4スロット保管・展示1台）
  const homeGarageSystem = new HomeGarageSystem();
  // 5-ATM1: 北通りコンビニ店内 ATM ＆ 銀行口座（旧セーブ欠損時は 0円・空履歴へ安全初期化）
  const bankSystem = new BankSystem(
    homeGarageSystem.hasInitialSave()
      ? homeGarageSystem.getInitialSavedBank()
      : undefined,
  );
  homeGarageSystem.setBankProvider(() => bankSystem.exportSaveRecord());
  // 5-KONBINI2: 北通りコンビニ買い物・所持アイテム・一時ブースト（旧セーブ欠損時は空状態へ安全初期化）
  const konbiniShopSystem = new KonbiniShopSystem(
    homeGarageSystem.hasInitialSave()
      ? homeGarageSystem.getInitialSavedInventory()
      : undefined,
  );
  homeGarageSystem.setInventoryProvider(() =>
    konbiniShopSystem.exportSaveRecord(),
  );
  // 6-TRAIN1a / 6-BAYSIDE2: 駅券売機・切符所持・竹芝エリア往復＆遊覧船チケット管理（旧セーブ欠損時は安全に初期値）
  const initialTrainTransitSave = homeGarageSystem.hasInitialSave()
    ? homeGarageSystem.getInitialSavedTrainTransit()
    : undefined;
  const trainTransitSystem = new TrainTransitSystem(initialTrainTransitSave);
  const baysideCruiseSystem = new TakeshibaCruiseSystem(
    initialTrainTransitSave,
  );
  homeGarageSystem.setTrainTransitProvider(() => ({
    ...trainTransitSystem.exportSaveRecord(),
    ...baysideCruiseSystem.exportSaveFields(),
  }));
  // 6-ISLAND1b: しおかぜじま 宝探し・センサー・図鑑・灯台双眼鏡のランタイム状態＆後方互換セーブ連携
  let islandTreasureState: IslandTreasureSaveRecord = homeGarageSystem.hasInitialSave()
    ? sanitizeIslandTreasureSave(homeGarageSystem.getInitialSavedIslandTreasure())
    : createDefaultIslandTreasureSave();
  homeGarageSystem.setIslandTreasureProvider(() => ({
    discoveredIds: [...islandTreasureState.discoveredIds],
    completionBonusClaimed: islandTreasureState.completionBonusClaimed,
  }));
  let islandTreasureSensorEnabled = true;
  let islandTreasureSensorBand: TreasureSensorBand = 'idle';
  let islandTreasureSensorDist: number | null = null;
  let islandTreasureSensorLabel = 'さがしてみよう';
  let islandTreasureSonarTimerSec = 0;
  let islandNearbyTreasureId: string | null = null;
  let islandNearbyTreasureName = '';
  let islandNearbyTreasureVerb = '';
  let islandTreasureBookOpen = false;
  let islandDiscoveryCard: IslandDiscoveryCardSnapshot | null = null;
  let islandNearbyBinoculars = false;
  let islandBinocularsActive = false;
  let islandBinocularsZoom: BinocularZoomLevel = 1;
  let islandBinocularsYaw: number = ISLAND_BINOCULARS_SPEC.initialLookYaw;
  let islandBinocularsPitch: number = ISLAND_BINOCULARS_SPEC.initialLookPitch;
  let islandBinocularsLandmark: BinocularDetectedLandmark | null = null;
  // 6-ISLAND2a: しおかぜじま 水上バイク＆3コース海上リングチャレンジ ランタイム状態＆後方互換セーブ連携
  let islandWatercraftSave: IslandWatercraftSaveRecord = homeGarageSystem.hasInitialSave()
    ? sanitizeIslandWatercraftSave(homeGarageSystem.getInitialSavedIslandWatercraft())
    : createDefaultIslandWatercraftSave();
  homeGarageSystem.setIslandWatercraftProvider(() => ({
    bestTimesMs: { ...islandWatercraftSave.bestTimesMs },
    bestRanks: { ...islandWatercraftSave.bestRanks },
    firstSBonusClaimed: { ...islandWatercraftSave.firstSBonusClaimed },
  }));
  const islandWatercraftSim: WatercraftSimState = createWatercraftSimState();
  const islandWatercraftEventsScratch: WatercraftStepEvents = {
    ringPassed: false,
    ringCombo: 0,
    courseFinished: false,
    buoyHit: false,
    sharkHit: false,
    sharkBreachStarted: false,
    sharkBreachReason: null,
    sharkEscaped: false,
    sharkGameOverReady: false,
    boundaryHit: false,
    outerBoundaryHit: false,
    boostStarted: false,
    jumpTakeoff: false,
    jumpTakeoffBoosted: false,
    jumpLanded: false,
    jumpLandImpactIntensity: 0,
    airBonusTier: 'none',
    airBonusLabel: '',
    airBonusBoostGain: 0,
    aerialRingPassed: false,
    rampSideHit: false,
  };
  let pendingUrlWarpTarget: DebugWarpTargetId | null =
    typeof window !== 'undefined'
      ? parseDebugWarpFromQuery(window.location.search)
      : null;
  let pendingWarpAfterPlayerLoad: DebugWarpTargetId | null = null;
  let islandNearbyWatercraftDock = false;
  let islandWatercraftMenuOpen = false;
  let islandWatercraftResult: WatercraftFinishOutcome | null = null;
  let islandWatercraftSharkGameOver: WatercraftSharkGameOverInfo | null = null;
  let islandWatercraftSharkWarnPulseTimerSec = 0;
  let islandWatercraftCamYawOffset = 0;
  let islandWatercraftCamFov = BINOCULAR_DEFAULT_TPS_FOV_DEG;
  let islandWatercraftHudEmitAccumSec = 0;
  const islandWatercraftCamPosScratch = new THREE.Vector3();
  const islandWatercraftCamLookScratch = new THREE.Vector3();
  const islandSharkPosScratch = new THREE.Vector3();
  const islandSharkImpactScratch = new THREE.Vector3();
  const islandBinoCamPosScratch = new THREE.Vector3();
  const islandBinoLookScratch = new THREE.Vector3();
  // PHASE 6-ISLAND2b: しおかぜじま 本格うみづり状態
  let islandFishingSave: IslandFishingSaveRecord = homeGarageSystem.hasInitialSave()
    ? sanitizeIslandFishingSave(homeGarageSystem.getInitialSavedIslandFishing())
    : createDefaultIslandFishingSave();
  homeGarageSystem.setIslandFishingProvider(() =>
    cloneFishingSave(islandFishingSave),
  );
  let islandFishingSessionRentalRodId: 'rental_family' | 'trial_bamboo' | null =
    null;
  let islandFishingModalTab: FishingModalTab = 'none';
  let islandFishingNearbyKind: FishingNearbyKind = 'none';
  let islandFishingNearbySpotId: FishingSpotId | null = null;
  let islandFishingNearbySpotLabel = '';
  const islandFishingNabura: NaburaState = createNaburaState('beach');
  const islandFishingSim: FishingSimState = createFishingSimState();
  const islandFishingEventsScratch: FishingStepEvents = {
    castStartedNow: false,
    castSplashNow: false,
    naburaHitNow: false,
    nibbleNow: false,
    biteStartedNow: false,
    hookSuccessNow: false,
    thrashStartedNow: false,
    reelTickNow: false,
    dragWarnNow: false,
    sharkPassTriggeredNow: false,
    caughtNow: false,
    escapedNow: false,
    lineSnappedNow: false,
  };
  let islandFishingTouchAimDir: -1 | 0 | 1 = 0;
  let islandFishingTouchActionHeld = false;
  let islandFishingPrevActionHeld = false;
  let islandFishingActionTapQueued = false;
  let islandFishingFoodBuff: FishingFoodBuffState | null = null;
  let islandFishingHudEmitAccumSec = 0;
  let islandFishingRevealHandled = false;
  const islandFishingCamPosScratch = new THREE.Vector3();
  const islandFishingCamLookScratch = new THREE.Vector3();
  const islandFishingPlayerPosScratch = new THREE.Vector3();

  // PHASE 6-ISLAND3a: 大型歴史ミステリー『消えた黒潮号と、しおかぜじまの真実』ランタイム状態＆後方互換セーブ連携
  let kuroshioMysterySave: KuroshioMysterySaveRecord = homeGarageSystem.hasInitialSave()
    ? sanitizeKuroshioMysterySave(homeGarageSystem.getInitialSavedKuroshioMystery())
    : createDefaultKuroshioMysterySave();
  homeGarageSystem.setKuroshioMysteryProvider(() =>
    cloneKuroshioMysterySave(kuroshioMysterySave),
  );
  let kuroshioNotebookOpen = false;
  let kuroshioEventModal: IslandKuroshioEventModalSnapshot | null = null;
  let kuroshioNearbyKind: KuroshioInteractableKind = 'none';
  let kuroshioNearbyLabel = '';
  let kuroshioNearbyVerb = '';
  let kuroshioBinoHoldSec = 0;
  let kuroshioBinoTickCooldownSec = 0;
  let kuroshioBinoLockSnap: IslandKuroshioBinocularLockSnapshot = {
    mode: 'none',
    progress01: 0,
    badgeLabel: '',
    message: '',
    subMessage: '',
  };
  let kuroshioToastMessage: string | null = null;
  let kuroshioToastTimerSec = 0;
  let kuroshioToastTimeoutId: number | null = null;
  let kuroshioPendingPrologueAfterDialogue = false;
  let kuroshioSharkSurgeTimerSec = 0;
  let kuroshioPendingAct3ModalAfterReveal = false;
  let kuroshioPuzzleOpen = false;
  let kuroshioUnlockCinematicActive = false;
  let kuroshioUnlockCinematicElapsedSec = 0;
  let kuroshioCinematicCueLocks = false;
  let kuroshioCinematicCueDoors = false;
  let kuroshioCinematicCueFanfare = false;
  let kuroshioNewspaperOpen = false;
  let kuroshioNewspaperAnimateSpin = false;
  let kuroshioPendingTickerAfterNewspaper = false;
  let kuroshioNewsTickerText: string | null = null;
  let kuroshioNewsTickerTimerSec = 0;
  let kuroshioTvNewsOpen = false;
  let kuroshioTvNewsSceneIndex = 0;
  const kuroshioCamPosScratch = new THREE.Vector3();
  const kuroshioCamLookScratch = new THREE.Vector3();

  const buildIslandPlaySnapshot = (): IslandPlayStatusSnapshot => {
    const compass = formatBinocularCompass(islandBinocularsYaw);
    const activeCourse = WATERCRAFT_COURSES[islandWatercraftSim.mode];
    const nextRingIsAerial = Boolean(
      activeCourse.isChallenge &&
        !islandWatercraftSim.finished &&
        activeCourse.rings[islandWatercraftSim.currentRingIndex]?.isAerial,
    );
    const activeFishingSpot = findFishingSpotDef(islandFishingSim.spotId);
    const naburaSpot = findFishingSpotDef(islandFishingNabura.spotId);
    const effectiveRodId = resolveActiveFishingRodId(
      islandFishingSave,
      islandFishingSessionRentalRodId,
    );
    return {
      discoveredIds: [...islandTreasureState.discoveredIds],
      discoveredCount: islandTreasureState.discoveredIds.length,
      totalCount: ISLAND_TREASURE_TOTAL_COUNT,
      completionBonusClaimed: islandTreasureState.completionBonusClaimed,
      sensorEnabled: islandTreasureSensorEnabled,
      sensorBand: islandTreasureSensorBand,
      sensorDistanceMeters: islandTreasureSensorDist,
      sensorLabel: islandTreasureSensorLabel,
      nearbyTreasureId: islandNearbyTreasureId,
      nearbyTreasureName: islandNearbyTreasureName,
      nearbyTreasureVerb: islandNearbyTreasureVerb,
      bookOpen: islandTreasureBookOpen,
      discoveryCard: islandDiscoveryCard ? { ...islandDiscoveryCard } : null,
      nearbyBinoculars: islandNearbyBinoculars,
      binocularsActive: islandBinocularsActive,
      binocularsZoom: islandBinocularsZoom,
      binocularsHeadingDeg: compass.headingDeg,
      binocularsCardinal: compass.cardinalLabel,
      binocularsLandmark: islandBinocularsLandmark
        ? { ...islandBinocularsLandmark }
        : null,
      watercraft: {
        nearbyDock: islandNearbyWatercraftDock,
        menuOpen: islandWatercraftMenuOpen,
        riding: islandWatercraftSim.active,
        mode: islandWatercraftSim.mode,
        courseTitle: activeCourse.title,
        isChallenge: activeCourse.isChallenge,
        elapsedMs: Math.round(islandWatercraftSim.elapsedMs),
        currentRingIndex: islandWatercraftSim.currentRingIndex,
        totalRings: islandWatercraftSim.totalRings,
        combo: islandWatercraftSim.combo,
        maxCombo: islandWatercraftSim.maxCombo,
        speedKmh: islandWatercraftSim.speedKmh,
        boostGauge: Math.round(islandWatercraftSim.boostGauge),
        isBoosting: islandWatercraftSim.isBoosting,
        isDrifting: islandWatercraftSim.isDrifting,
        sharkWarningLevel: islandWatercraftSim.sharkWarningLevel,
        sharkThreatStage: islandWatercraftSim.sharkThreatStage,
        sharkAttackGauge: islandWatercraftSim.sharkAttackGauge,
        sharkAttackPhase: islandWatercraftSim.sharkAttackPhase,
        sharkGameOver: islandWatercraftSharkGameOver
          ? { ...islandWatercraftSharkGameOver }
          : null,
        nearDockReturn: islandWatercraftSim.nearDockReturn,
        isAirborne: islandWatercraftSim.isAirborne,
        jumpHeightMeters: islandWatercraftSim.jumpY,
        airBonusTier: islandWatercraftSim.lastAirBonusTier,
        airBonusLabel: islandWatercraftSim.lastAirBonusLabel,
        airBonusBoostGain: islandWatercraftSim.lastAirBonusBoostGain,
        airBonusAirTimeSec: islandWatercraftSim.lastAirBonusAirTimeSec,
        nextRingIsAerial,
        result: islandWatercraftResult ? { ...islandWatercraftResult } : null,
        records: {
          bestTimesMs: { ...islandWatercraftSave.bestTimesMs },
          bestRanks: { ...islandWatercraftSave.bestRanks },
          firstSBonusClaimed: { ...islandWatercraftSave.firstSBonusClaimed },
        },
      },
      fishing: {
        nearbyKind: islandFishingNearbyKind,
        nearbySpotId: islandFishingNearbySpotId,
        nearbySpotLabel: islandFishingNearbySpotLabel,
        active: islandFishingSim.active,
        spotId: islandFishingSim.spotId,
        spotLabel: activeFishingSpot.hiraganaLabel,
        phase: islandFishingSim.phase,
        aimYawOffset: islandFishingSim.aimYawOffset,
        castPower01: islandFishingSim.castPower01,
        naburaActive: islandFishingNabura.active,
        naburaSpotId: islandFishingNabura.spotId,
        naburaSpotLabel: naburaSpot.hiraganaLabel,
        naburaDirectHit: islandFishingSim.naburaDirectHit,
        biteTimerRatio:
          islandFishingSim.biteWindowSec > 0
            ? Math.max(
                0,
                Math.min(
                  1,
                  islandFishingSim.biteRemainingSec /
                    islandFishingSim.biteWindowSec,
                ),
              )
            : 0,
        fishDistanceM: Math.round(islandFishingSim.fishDistanceM * 10) / 10,
        fishMaxDistanceM: Math.round(islandFishingSim.fishMaxDistanceM * 10) / 10,
        lineTension: Math.round(islandFishingSim.lineTension),
        isThrashing: islandFishingSim.isThrashing,
        isKuroshioBottleHooked: islandFishingSim.isKuroshioBottleHooked,
        sharkThrillActive: islandFishingSim.sharkThrillActive,
        catchReveal: islandFishingSim.revealInfo
          ? { ...islandFishingSim.revealInfo }
          : null,
        failReason: islandFishingSim.failReason,
        metalJigLost: islandFishingSim.metalJigLost,
        modalTab: islandFishingModalTab,
        equippedRodId: effectiveRodId,
        sessionRentalRodId: islandFishingSessionRentalRodId,
        equippedBaitId: islandFishingSave.equippedBaitId,
        save: cloneFishingSave(islandFishingSave),
        foodBuff: islandFishingFoodBuff ? { ...islandFishingFoodBuff } : null,
      },
      kuroshio: (() => {
        const act4BuoysActive =
          islandWatercraftSim.active &&
          isKuroshioAct4BuoysActive(
            kuroshioMysterySave.stage,
            islandWatercraftSim.mode,
            activeCourse.isChallenge,
          );
        const nearestBuoy = act4BuoysActive
          ? findNearestUnclearedKuroshioBuoy(
              islandWatercraftSim.x,
              islandWatercraftSim.z,
              kuroshioMysterySave.clearedBuoyIds,
            )
          : null;
        return {
          stage: kuroshioMysterySave.stage,
          discoveredClueIds: [...kuroshioMysterySave.discoveredClueIds],
          foundFragments: [...kuroshioMysterySave.foundFragments],
          clearedBuoyIds: [...kuroshioMysterySave.clearedBuoyIds],
          compassUnlocked: kuroshioMysterySave.compassUnlocked,
          watercraftGoldSkin: kuroshioMysterySave.watercraftGoldSkin,
          completedAtIso: kuroshioMysterySave.completedAtIso ?? null,
          act4BuoysActive,
          nearestBuoyDistMeters: nearestBuoy
            ? Math.round(nearestBuoy.distanceMeters)
            : null,
          notebookOpen: kuroshioNotebookOpen,
          puzzleOpen: kuroshioPuzzleOpen,
          unlockCinematicActive: kuroshioUnlockCinematicActive,
          newspaperOpen: kuroshioNewspaperOpen,
          newspaperAnimateSpin: kuroshioNewspaperAnimateSpin,
          newsTickerText: kuroshioNewsTickerText,
          tvNewsOpen: kuroshioTvNewsOpen,
          tvNewsSceneIndex: kuroshioTvNewsSceneIndex,
          eventModal: kuroshioEventModal
            ? {
                ...kuroshioEventModal,
                bodyLines: [...kuroshioEventModal.bodyLines],
                ...(kuroshioEventModal.cipherLines
                  ? { cipherLines: [...kuroshioEventModal.cipherLines] }
                  : {}),
              }
            : null,
          nearbyKind: kuroshioNearbyKind,
          nearbyLabel: kuroshioNearbyLabel,
          nearbyVerb: kuroshioNearbyVerb,
          binocularLock: { ...kuroshioBinoLockSnap },
          toastMessage: kuroshioToastMessage,
        };
      })(),
    };
  };
  // 5-LOOP1: 統合ミッション（配達・バス運行・タイムアタック報酬連携）＆アンロック／カスタムペイント／シティランク
  const savedProgression = homeGarageSystem.getInitialSavedProgression();
  if (savedProgression) {
    walletSystem.syncFromSave(savedProgression.walletBalance);
    timeAttackSystem.syncSavedRecords(
      savedProgression.bestTimeAttackMs,
      savedProgression.timeAttackClears,
    );
  }
  const initialTaStatus = timeAttackSystem.getStatus();
  const missionLoopSystem = new MissionLoopSystem(
    scene,
    collisionWorld,
    savedProgression ?? {
      walletBalance: walletSystem.getBalance(),
      totalEarnedYen: 0,
      deliveryClears: 0,
      busClears: 0,
      timeAttackClears: initialTaStatus.clearCount,
      bestTimeAttackMs: initialTaStatus.bestTimeMs,
      unlockedItemIds: [],
      selectedPaintId: 'default',
      selectedHornId: 'standard',
    },
    walletSystem.getBalance(),
  );
  homeGarageSystem.setProgressionProvider(() =>
    missionLoopSystem.exportProgression(walletSystem.getBalance()),
  );
  const missionTickScratch: MissionLoopTickResult = {
    stateChanged: false,
    event: 'none',
    rewardYen: 0,
    rankedUp: false,
  };
  const homeUpdateScratch: PlayerHomeUpdateResult = {
    isInsideHome: false,
    isInsideGarage: false,
    isOnSecondFloor: false,
    indoorCeilingY: PLAYER_HOME_METRICS.houseInteriorBounds.ceilingY - 0.22,
    isNearBed: false,
    isNearGaragePanel: false,
    isDoorOpen: false,
    isBalconyDoorOpen: false,
    isShutterOpen: false,
    isShoesOff: false,
    shoesTransition: 'none',
    nearbyGimmick: 'none',
    tvChannel: 0,
    kitchenFaucetOn: false,
    fridgeOpen: false,
    bathOn: false,
    vanityFaucetOn: false,
    faucetAudioLevel: 0,
    showerAudioLevel: 0,
    kuroshioCompleted: false,
  };
  const konbiniNorthScratch: KonbiniNorthUpdateResult = {
    isInsideKonbini: false,
    enteredThisFrame: false,
    doorOpen01: 0,
    interiorVisible: false,
    indoorCeilingY: KONBINI_NORTH_METRICS.indoorCeilingY,
    isNearAtm: false,
    isNearShop: false,
    nearbyShelfZoneId: null,
  };
  const tvLiveCtxScratch: HomeTvLiveContext = {
    timeOfDay: 'day',
    weather: 'sunny',
    walletBalance: walletSystem.getBalance(),
    cityRankLevel: 1,
    cityRankTitle: 'ビギナー市民',
    kuroshioCompleted: false,
  };
  let canOpenGarageShutter = true;
  const playgroundInputScratch: PlaygroundFrameInput = {
    moveX: 0,
    moveY: 0,
    actionPressed: false,
    actionHeld: false,
  };
  let dogSystem: DogSystem | null = null;
  let wildlifeSystem: WildlifeSystem | null = null;
  const wildlifeTickScratch: WildlifeTickResult = { pigeonsFlushedCount: 0 };
  const benchPosScratch = new THREE.Vector3();
  let policeSystem: PoliceSystem | null = null;
  let arrestCinematic: ArrestCinematicController | null = null;
  let policeAlertMessage: string | null = null;
  let policeAlertTone: 'wanted' | 'arrest' | 'escape' | 'info' = 'info';
  let policeAlertUntilMs = 0;

  const showPoliceAlert = (
    message: string,
    tone: 'wanted' | 'arrest' | 'escape' | 'info',
    durationMs = 4200,
  ) => {
    policeAlertMessage = message;
    policeAlertTone = tone;
    policeAlertUntilMs = performance.now() + durationMs;
  };

  const pedHitScratch: PedestrianHitCheckResult = {
    hitCount: 0,
    severe: false,
    hitX: 0,
    hitZ: 0,
  };
  const policeAudioScratch: PoliceAudioSnapshot = {
    sirenActive: false,
    nearestDistanceMeters: 999,
    urgency01: 0,
    closingSpeedMs: 0,
    activeCruiserCount: 0,
  };

  // 5-B / 5-B2: 全車両共有の軽量ダメージエフェクト（火花・白煙/黒煙・炎・爆発・飛散破片・リングバッファ路面オイル漏れ痕）
  const damageEffects = new VehicleDamageEffects(scene);
  const damageTickScratch: VehicleDamageTickResult = {
    impact: null,
    fireBeep: false,
    fireBeepUrgency: 0,
    explodedNow: false,
    wreckLandedNow: false,
    readyToRespawn: false,
    fireLightIntensity: 0,
    fireLightX: 0,
    fireLightY: 0,
    fireLightZ: 0,
  };
  const respawnSearchPosScratch = new THREE.Vector3();
  let ejectDamageFlashTimeMs = 0;
  let vehicleAlertMessage: string | null = null;
  let vehicleAlertTone: 'danger' | 'info' | 'success' = 'info';
  let vehicleAlertUntilMs = 0;

  const showVehicleAlert = (
    message: string,
    tone: 'danger' | 'info' | 'success',
    durationMs = 3600,
  ) => {
    vehicleAlertMessage = message;
    vehicleAlertTone = tone;
    vehicleAlertUntilMs = performance.now() + durationMs;
  };

  // 3-G / 4-A調整: プレイヤー運転車両の前方路面照射用 SpotLight（常設・影オフ・強度0で消灯しシェーダ再コンパイル回避）
  // 夜間高速走行時に前方のカーブ・白線・ガードレールをしっかり照らせる照射距離 (88m) と広がり角 (54°) に調整
  const playerHeadlightSpot = new THREE.SpotLight(
    0xfff5e0,
    0,
    88,
    Math.PI * 0.3,
    0.68,
    1.25,
  );
  playerHeadlightSpot.castShadow = false;
  scene.add(playerHeadlightSpot);
  scene.add(playerHeadlightSpot.target);

  const sunOffsetScratch = new THREE.Vector3(18, 30, 14);
  const headlightOriginScratch = new THREE.Vector3();
  const headlightTargetScratch = new THREE.Vector3();
  let timeOfDayController: TimeOfDayController | null = null;
  let weatherController: WeatherController | null = null;
  // FIX-BUDDY1-TDZ: emitStatus 等の同期コールバックより前に初期化して TDZ (ReferenceError) を防止
  let crowdNpcManager: CrowdNpcManager | null = null;
  let buddyManager: BuddyManager | null = null;

  // 3-D: iPad Safari 対応 Web Audio 音響エンジン（ゼロアロケーション更新用フレームを事前確保）
  const vehicleAudioFrame: VehicleAudioFrame = {
    isDriving: false,
    speedKmh: 0,
    maxSpeedKmh: 110,
    throttle: 0,
    brake: 0,
    handbrake: false,
    isReversing: false,
    profile: 'standard',
  };
  const bicycleRideStateScratch: BicycleRideState = {
    speedMs: 0,
    throttle: 0,
    steerAngleRad: 0,
    leanRollRad: 0,
    crankAngleRad: 0,
    isPedaling: false,
    stopFootBlend: 0,
    reverseBlend: 0,
    reverseCycleRad: 0,
    crankRig: null,
  };
  let audioMuted = false;
  let audioUnlocked = false;
  let emitStatusSafe: (() => void) | null = null;
  const soundManager = new SoundManager((audioState) => {
    audioMuted = audioState.muted;
    audioUnlocked = audioState.unlocked;
    emitStatusSafe?.();
  });
  impactDamageEffects = damageEffects;
  impactSoundManager = soundManager;

  // PHASE 5-UI1: 起動時はタイトル画面（ライブ都市背景＋シネマティックタイトルカメラ）
  let appScreenMode: AppScreenMode = 'title';
  let hasActiveSession = false;
  let currentSettings: GameSettingsV1 = loadGameSettings();
  // PHASE 5-KONBINI3b: 既存セーブ（my3dgame.save.v1）と独立設定（my3dgame.settings.v1）のけいさんモード後方互換同期
  const savedPaymentPractice = homeGarageSystem.getInitialSavedPaymentPracticeEnabled();
  if (typeof savedPaymentPractice === 'boolean') {
    let hasExplicitSettingFlag = false;
    try {
      const rawSettings = window.localStorage.getItem('my3dgame.settings.v1');
      if (rawSettings) {
        const parsed = JSON.parse(rawSettings) as Record<string, unknown>;
        if (parsed && typeof parsed.paymentPracticeMode === 'boolean') {
          hasExplicitSettingFlag = true;
        }
      }
    } catch {
      // ignore storage errors
    }
    if (!hasExplicitSettingFlag && currentSettings.paymentPracticeMode !== savedPaymentPractice) {
      currentSettings = {
        ...currentSettings,
        paymentPracticeMode: savedPaymentPractice,
      };
      saveGameSettings(currentSettings);
    }
  }
  homeGarageSystem.setPaymentPracticeProvider(
    () => currentSettings.paymentPracticeMode,
  );
  let titleSaveSummary: TitleSaveSummary = extractTitleSaveSummary(loadGameSave());

  // PHASE 5-NPC3a / 5-NPC3b: NPC近接会話セッション（重要NPC信頼度セーブ連動）＆ゼロアロケーション近接検知バッファ
  const NPC_TALK_RANGE_METERS = 2.8;
  const npcDialogueSession = new NpcDialogueSession();
  npcDialogueSession.loadRelations(homeGarageSystem.getInitialSavedNpcRelations());
  homeGarageSystem.setNpcRelationsProvider(() =>
    npcDialogueSession.exportRelations(),
  );
  const nearbyTalkableCitizenScratch: NearbyTalkableCitizenOut = {
    found: false,
    npcId: '',
    npcKind: 'citizen',
    npcRole: 'resident',
    x: 0,
    y: 0,
    z: 0,
    distanceMeters: Infinity,
  };
  const nearbyTakeshibaNpcScratch: TakeshibaTalkableNpcOut = {
    found: false,
    npcId: '',
    speakerName: '',
    speakerSubtitle: '',
    dialogueRole: 'tourist_plaza',
    distanceMeters: Infinity,
    x: 0,
    z: 0,
  };
  const nearbyIslandNpcScratch: IslandTalkableNpcOut = {
    found: false,
    npcId: '',
    speakerName: '',
    speakerSubtitle: '',
    dialogueRole: 'island_tourist_pier',
    distanceMeters: Infinity,
    x: 0,
    y: 0,
    z: 0,
  };
  let lastNearbyTalkNpcId: string | null = null;
  let npcDialogueOpenedAtMs = 0;
  let activeWorldLinkNpcId: VrWorldLinkNpcId | null = null;

  const refreshTitleSaveSummary = () => {
    titleSaveSummary = extractTitleSaveSummary(loadGameSave());
  };

  const persistNpcRelationsIfDirty = () => {
    if (!npcDialogueSession.consumeRelationsDirty()) return;
    homeGarageSystem.saveProgressionImmediate(
      timeOfDayController?.getMode() ?? 'day',
      weatherController?.getMode() ?? 'sunny',
      coinSystem.getStatus().totalCollected,
    );
    refreshTitleSaveSummary();
  };

  // FIX-LIGHTING-TONE / FIX-STATION-LIGHTING: ライティング・露出・環境マップの単一同期フック（初期化後に本体を接続）
  let syncLightingAndTone = (_options?: { rebuildEnv?: boolean }): void => {
    rendererBundle.syncColorManagement();
  };

  const applySettingsToEngine = (
    next: GameSettingsV1,
    persist: boolean,
  ): void => {
    const prevQuality = currentSettings.qualityPreset;
    currentSettings = sanitizeSettings(next);
    if (persist) {
      saveGameSettings(currentSettings);
    }

    // 1. 画質プリセット → DPR レンジと即時適用（castShadow は全プリセットで追加 0）
    const qSpec = QUALITY_PRESET_SPECS[currentSettings.qualityPreset];
    if (prevQuality !== currentSettings.qualityPreset || !persist) {
      const targetDpr = Math.min(window.devicePixelRatio || 1, qSpec.defaultDpr);
      currentDpr = Math.max(qSpec.minDpr, Math.min(qSpec.maxDpr, Number(targetDpr.toFixed(2))));
      rendererBundle.setDpr(currentDpr, qSpec.minDpr, qSpec.maxDpr);
      syncLightingAndTone();
    }

    // 2. カメラ感度 → ThirdPersonCamera へ反映
    const sensSpec = CAMERA_SENSITIVITY_SPECS[currentSettings.cameraSensitivity];
    tpsCamera.setSensitivityMultiplier(sensSpec.multiplier);

    // 3. オーディオ設定 → 既存常設 masterGain へ反映（新規ノード生成ゼロ）
    soundManager.setMasterVolume(currentSettings.masterVolume / 100);
    if (soundManager.isMuted() !== currentSettings.muted) {
      soundManager.setMuted(currentSettings.muted);
    }
    audioMuted = soundManager.isMuted();
  };

  applySettingsToEngine(currentSettings, false);
  soundManager.setMenuAudioMode('title');
  tpsCamera.updateTitleLiveCamera(0, focusPos);
  const playgroundAudioCallbacks: PlaygroundAudioCallbacks = {
    onSwingCreak: (lvl) => soundManager.playSwingCreak(lvl),
    onSwingWhoosh: (lvl) => soundManager.playSwingWhoosh(lvl),
    onSlideStep: () => soundManager.playFootstep(false),
    onSlideWhoosh: (dur, isConcrete) => soundManager.playSlideWhoosh(dur, isConcrete),
    onSlideLand: (impact) => soundManager.playLanding(impact),
    onSpringBounce: (lvl) => soundManager.playSpringBounce(lvl),
  };

  let rafId = 0;
  let frameCount = 0;
  let lastFrameTime = performance.now();
  let lastFpsTime = lastFrameTime;
  let lastHudUpdateTime = lastFrameTime;
  let lastDprAdjustTime = lastFrameTime;
  let currentFps = 0;

  const findNearestEnterableVehicle = (
    pos: THREE.Vector3,
  ): VehicleController | null => {
    let best: VehicleController | null = null;
    let bestDist = Infinity;
    for (const vc of vehicleControllers) {
      if (!vc.isPlayerNearDoor(pos)) continue;
      const dist = vc.getDoorDistance(pos);
      if (dist < bestDist) {
        bestDist = dist;
        best = vc;
      }
    }
    return best;
  };

  const emitStatus = () => {
    if (isDisposed) return;
    const nowMs = performance.now();
    if (vehicleAlertMessage !== null && nowMs > vehicleAlertUntilMs) {
      vehicleAlertMessage = null;
    }
    if (policeAlertMessage !== null && nowMs > policeAlertUntilMs) {
      policeAlertMessage = null;
    }
    const telemetry = playerController?.getTelemetry();
    const vehicleTelemetry = activeVehicle?.getTelemetry();
    const activePos =
      controlMode === 'vehicle' && vehicleTelemetry
        ? vehicleTelemetry.position
        : (telemetry?.position ?? { x: 0, y: 0, z: 0 });
    const totalBoundWheels = loadedVehicles.reduce(
      (sum, v) => sum + v.rig.boundWheelCount,
      0,
    );
    onStatusUpdate({
      isWebGL2,
      dpr: currentDpr,
      dracoReady,
      fps: currentFps,
      controlMode,
      canEnterVehicle,
      canExitVehicle,
      activeVehicleName: activeVehicle?.getDisplayName() ?? null,
      activeVehicleType: activeVehicle?.getType() ?? null,
      activeVehicleDamageImmune: activeVehicle?.isDamageImmune() ?? false,
      nearbyVehicleName: nearbyVehicle?.getDisplayName() ?? null,
      vehicleSpeedKmh: vehicleTelemetry?.speedKmh ?? 0,
      vehicleGear: vehicleTelemetry?.gear ?? 'P',
      vehicleSpeedMode: vehicleTelemetry?.speedMode ?? 'CITY',
      vehicleSpeedLimitKmh: vehicleTelemetry?.speedLimitKmh ?? 45,
      vehicleHp: vehicleTelemetry?.hp ?? 100,
      vehicleDamageState: vehicleTelemetry?.damageState ?? 'intact',
      vehicleBurnRemainingSec: vehicleTelemetry?.burnRemainingSec ?? 0,
      ejectDamageFlashTimeMs,
      vehicleAlertMessage,
      vehicleAlertTone,
      playerLoaded: loadedPlayer !== null,
      playerError,
      playerHeight: loadedPlayer?.info.heightMeters ?? 0,
      jointCount: loadedPlayer?.info.jointCount ?? 0,
      playerState: telemetry?.state ?? 'idle',
      animationName:
        controlMode === 'vehicle'
          ? `Driving ${activeVehicle?.getDisplayName() ?? ''} (${vehicleTelemetry?.gear ?? 'P'})`
          : homeGarageSystem.isShowerActive()
            ? 'Showering (Home)'
            : homeGarageSystem.isSittingOnHomeSeat()
              ? 'Sitting (Home)'
              : playgroundPlaySystem.isPlaying()
                ? `Playground (${playgroundPlaySystem.getActiveLabel() ?? ''})`
                : streetLifeSystem.isSittingOnBench()
                  ? 'Sitting (Bench Scenic)'
                  : (telemetry?.animationName ?? 'Loading...'),
      speed:
        controlMode === 'vehicle'
          ? Math.abs(vehicleTelemetry?.speedMs ?? 0)
          : (telemetry?.speed ?? 0),
      position: activePos,
      cityLoadedCount: cityProgress.loadedCount,
      cityTotalCount: cityProgress.totalCount,
      cityFailedCount: cityProgress.failedCount,
      colliderCount: collisionWorld.getColliderCount(),
      envStatus,
      heroVehicleLoaded: loadedVehicles.length > 0,
      heroVehicleError,
      heroVehicleWheels: totalBoundWheels,
      drivableVehicleCount: loadedVehicles.length,
      drivableVehicleTotal: DRIVABLE_VEHICLES.length,
      trafficLoadedCount: trafficStatus.loadedCount,
      trafficTotalCount: trafficStatus.totalCount,
      pedestrianLoadedCount: pedestrianStatus.loadedCount,
      pedestrianActivePoolCount: pedestrianStatus.activePoolCount,
      pedestrianTotalCount: pedestrianStatus.totalCount,
      dogLoadedCount: dogSystem?.getLoadedCount() ?? 0,
      dogTotalCount: dogSystem?.getTotalCount() ?? 3,
      skyBirdCount: wildlifeSystem?.getSkyBirdCount() ?? 16,
      pigeonCount: wildlifeSystem?.getPigeonCount() ?? 12,
      trafficLightLabel: trafficLights.getHudLabel(),
      audioMuted,
      audioUnlocked,
      timeOfDay: timeOfDayController?.getMode() ?? 'day',
      weather: weatherController?.getMode() ?? 'sunny',
      coins: coinSystem.getStatus(),
      timeAttack: timeAttackSystem.getStatus(),
      wallet: walletSystem.getStatus(),
      police: policeSystem
        ? policeSystem.getStatus()
        : {
            wantedLevel: 0,
            wantedLabel: WANTED_LEVEL_LABELS[0],
            phase: 'clear',
            searchRemainingSec: 0,
            searchDurationSec: 18,
            arrestProgress01: 0,
            arrestRemainingSec: 3,
            activeCruiserCount: 0,
            templateReady: false,
            lastArrestContext: null,
          },
      policeAlertMessage,
      policeAlertTone,
      arrestCinematic: arrestCinematic
        ? arrestCinematic.getStatus()
        : {
            active: false,
            stage: 'inactive',
            elapsedSec: 0,
            letterbox01: 0,
            fadeBlack01: 0,
            showResult: false,
            canSkipResult: false,
            resultAutoContinueSec: 0,
            context: null,
          },
      streetLife: streetLifeSystem.getStatus(),
      playground: playgroundPlaySystem.getStatus(),
      homeGarage: homeGarageSystem.getStatus(),
      missionLoop: (() => {
        const m = missionLoopSystem.getStatus();
        tvLiveCtxScratch.cityRankLevel = m.cityRankLevel;
        tvLiveCtxScratch.cityRankTitle = m.cityRankTitle;
        return m;
      })(),
      appScreenMode,
      hasActiveSession,
      settings: { ...currentSettings },
      titleSaveSummary,
      npcDialogue:
        activeWorldArea === 'takeshiba'
          ? npcDialogueSession.buildStatusSnapshot(
              nearbyTakeshibaNpcScratch.found,
              nearbyTakeshibaNpcScratch.found
                ? nearbyTakeshibaNpcScratch.npcId
                : null,
              nearbyTakeshibaNpcScratch.found
                ? nearbyTakeshibaNpcScratch.speakerName
                : '',
              nearbyTakeshibaNpcScratch.found
                ? nearbyTakeshibaNpcScratch.distanceMeters
                : Infinity,
              'citizen',
            )
          : activeWorldArea === 'island'
            ? npcDialogueSession.buildStatusSnapshot(
                nearbyIslandNpcScratch.found,
                nearbyIslandNpcScratch.found
                  ? nearbyIslandNpcScratch.npcId
                  : null,
                nearbyIslandNpcScratch.found
                  ? nearbyIslandNpcScratch.speakerName
                  : '',
                nearbyIslandNpcScratch.found
                  ? nearbyIslandNpcScratch.distanceMeters
                  : Infinity,
                'citizen',
              )
            : npcDialogueSession.buildStatusSnapshot(
                nearbyTalkableCitizenScratch.found,
                nearbyTalkableCitizenScratch.found
                  ? nearbyTalkableCitizenScratch.npcId
                  : null,
                nearbyTalkableCitizenScratch.found
                  ? resolveCitizenSpeakerInfo(
                      nearbyTalkableCitizenScratch.npcId,
                      nearbyTalkableCitizenScratch.npcRole,
                    ).name
                  : '',
                nearbyTalkableCitizenScratch.found
                  ? nearbyTalkableCitizenScratch.distanceMeters
                  : Infinity,
                nearbyTalkableCitizenScratch.found
                  ? nearbyTalkableCitizenScratch.npcKind
                  : 'citizen',
              ),
      bank: bankSystem.getStatusSnapshot(),
      konbiniShop: konbiniShopSystem.getStatusSnapshot(),
      trainTransit: trainTransitSystem.getStatus(),
      baysideCruise: baysideCruiseSystem.getStatus(),
      islandPlay: buildIslandPlaySnapshot(),
      buddy: buddyManager
        ? buddyManager.getStatusSnapshot()
        : createInitialBuddyStatusSnapshot(
            homeGarageSystem.getInitialSavedBuddyKaccho(),
          ),
      zeroFrontier: vrSessionManager
        ? vrSessionManager.getStatusSnapshot()
        : createInitialZeroFrontierStatus(),
      vrCombat: vrCombatManager
        ? vrCombatManager.getHudSnapshot()
        : createInitialVrCombatHudSnapshot(),
      activeWorldLinkNpcId,
    });
  };
  emitStatusSafe = emitStatus;

  // 1-E: Poly Haven 1K PBR (asphalt_01 / concrete_pavement / HDRI) + 日本の街区地面・交差点
  const cityEnv = createCityEnvironment(
    scene,
    renderer,
    (nextEnvStatus) => {
      envStatus = nextEnvStatus;
      syncLightingAndTone();
      emitStatus();
    },
    sharedPbr,
  );

  // 3-G / 5-WTH1 / FIX-LIGHTING-TONE: 昼・夕方・夜の時間帯切替コントローラー（露出カーブ連動）
  timeOfDayController = new TimeOfDayController(scene, dirLight, hemiLight, {
    setDayHdriBackgroundVisible: (visible) =>
      cityEnv.setDayHdriBackgroundVisible(visible),
    setToneMappingExposure: (exposure) => {
      rendererBundle.syncColorManagement(exposure);
    },
  });

  // 5-A: 天候切替システム（晴れ・曇り・雨・霧＋雨粒パーティクル＋濡れた路面/車体）
  weatherController = new WeatherController(scene);
  weatherController.registerRoadMaterials(
    cityEnv.asphaltMaterial,
    cityEnv.pavementMaterial,
  );

  const oceanAtmoSunDirScratch = new THREE.Vector3(0.42, 0.55, -0.72);
  const oceanAtmoFogColorScratch = new THREE.Color(0xcce6fc);
  const oceanAtmoInputScratch: TakeshibaOceanAtmosphereInput = {
    nightFactor: 0,
    sunsetFactor: 0,
    sunDir: oceanAtmoSunDirScratch,
    fogColor: oceanAtmoFogColorScratch,
    fogDensity: 0.00145,
  };
  const cruiseEventAudioHooks: CruiseEventAudioHooks = {
    onDolphinSplash: () => soundManager.playDolphinSplash(),
    onWhaleCall: () => soundManager.playWhaleCall(),
    onWhaleSplash: () => soundManager.playWhaleSplash(),
    onFireworkLaunch: () => soundManager.playFireworkLaunch(),
    onFireworkBurst: (intensity01) => soundManager.playFireworkBurst(intensity01),
  };

  const syncTakeshibaOceanAtmosphere = (): void => {
    if ((!takeshibaArea && !islandArea) || !timeOfDayController) return;
    const nf = timeOfDayController.getNightFactor();
    const sf =
      timeOfDayController.getMode() === 'sunset' ? Math.max(0, 1 - nf * 0.45) : 0;
    timeOfDayController.getSunOffset(oceanAtmoSunDirScratch);
    if (oceanAtmoSunDirScratch.lengthSq() > 1e-6) {
      oceanAtmoSunDirScratch.normalize();
    } else {
      oceanAtmoSunDirScratch.set(0.42, 0.55, -0.72).normalize();
    }
    timeOfDayController.getFogColor(oceanAtmoFogColorScratch);
    const fogDensity =
      scene.fog instanceof THREE.FogExp2 ? scene.fog.density : 0.00145;
    (oceanAtmoInputScratch as { nightFactor: number }).nightFactor = nf;
    (oceanAtmoInputScratch as { sunsetFactor: number }).sunsetFactor = sf;
    (oceanAtmoInputScratch as { fogDensity: number }).fogDensity = fogDensity;
    if (activeWorldArea === 'takeshiba') {
      takeshibaArea?.syncOceanAtmosphere(oceanAtmoInputScratch);
    } else if (activeWorldArea === 'island') {
      islandArea?.syncOceanAtmosphere(oceanAtmoInputScratch);
    }
  };

  syncLightingAndTone = (options?: { rebuildEnv?: boolean }): void => {
    // FIX-ZF-VISUAL-LIGHT-ZOOM: VR 試験室滞在中の動的 DPR 調整・リサイズ・復帰時に街ライトや夜間露出が誤上書きされないよう完全隔離
    if (vrVisualsIsolated && applyVrStageLightingImmediate) {
      applyVrStageLightingImmediate(options);
      return;
    }
    if (options?.rebuildEnv) {
      cityEnv.rebuildEnvironment();
    } else {
      cityEnv.ensureEnvironmentAttached();
    }
    dirLight.visible = true;
    hemiLight.visible = true;
    rendererBundle.syncColorManagement();
    timeOfDayController?.setAreaAtmosphereProfile(activeWorldArea);
    timeOfDayController?.forceSync(
      weatherController?.getLightingModifier() ?? null,
      cityEnv.hasLoadedHdri(),
    );
    if (activeWorldArea === 'takeshiba') {
      takeshibaArea?.setNightFactor(timeOfDayController?.getNightFactor() ?? 0);
      syncTakeshibaOceanAtmosphere();
    } else if (activeWorldArea === 'island') {
      islandArea?.setNightFactor(timeOfDayController?.getNightFactor() ?? 0);
      syncTakeshibaOceanAtmosphere();
    }
  };

  // 5-HOME1: ローカルセーブがある場合は保存済み天候・時間帯を即時復元
  if (homeGarageSystem.hasInitialSave()) {
    weatherController.setModeImmediate(homeGarageSystem.getInitialSavedWeather());
    timeOfDayController.setModeImmediate(
      homeGarageSystem.getInitialSavedTimeOfDay(),
      weatherController.getLightingModifier(),
    );
  }
  syncLightingAndTone();
  // 5-F3a: リアルな地面の水たまり（36箇所・1 DC InstancedMesh・鏡面反射・GPU波紋・足元/タイヤ水しぶき）
  const rainPuddles = new RainPuddleSystem(scene, maxAnisotropy);
  const puddleSampleScratch: PuddleSampleResult = {
    inPuddle: false,
    depth01: 0,
    surfaceY: 0,
  };

  // 5-G4b: ベイク接地影（AOデカール）＆路面・歩道ディテール（L字側溝・マンホール・点字ブロック）参照
  let groundDetails: GroundDetailsHandle | null = null;
  // 5-G4e: 日本らしい生活感小物（室外機・自販機横ゴミ箱・公園見切り縁石）参照
  let livingStreetProps: LivingStreetPropsHandle | null = null;

  // 1-D: 承認済み単体 GLB モデルの街区配置 & OBB コライダー構築
  const cityBuilder = buildJapaneseCity(
    scene,
    collisionWorld,
    maxAnisotropy,
    (progress) => {
      cityProgress = progress;
      emitStatus();
    },
    (vehicleRoot) => {
      weatherController?.registerVehicleObject(vehicleRoot);
    },
    sharedPbr,
    (footprint) => {
      groundDetails?.updateDynamicAo(footprint);
      livingStreetProps?.syncAssetFootprint(footprint);
    },
  );

  // 5-C1: 警察手配・追跡AI・逃走＆確保システム（既存パトカー GLB のジオメトリ＆マテリアルを cityBuilder と完全共有）
  policeSystem = new PoliceSystem(
    scene,
    collisionWorld,
    walletSystem,
    cityBuilder.getSharedTemplate(POLICE_CRUISER_GLB_URL, 'vehicles'),
    () => {
      emitStatus();
    },
  );
  policeSystem.onLifecycleEvent((ev) => {
    if (isDisposed) return;
    if (ev.type === 'wanted_up') {
      soundManager.playWantedUp(ev.level);
      const label = WANTED_LEVEL_LABELS[ev.level];
      const reinforceNote =
        ev.level === 3 && ev.reinforcementsSpawned ? ' パトカー増援出動！' : '';
      if (ev.offense === 'konbini_shoplifting') {
        showPoliceAlert(
          `🚨 未精算のまま逃げたため、店員が警察に通報しました！（手配 ★${ev.level}【${label}】${reinforceNote}）`,
          'wanted',
          5200,
        );
      } else {
        const reason =
          ev.offense === 'pedestrian_hit'
            ? '歩行者への接触！'
            : ev.offense === 'police_collision'
              ? 'パトカーへの衝突！'
              : '一般車両への激しい衝突！';
        showPoliceAlert(
          `🚨 手配レベル ★${ev.level}【${label}】${reason}${reinforceNote}`,
          'wanted',
          4200,
        );
      }
      emitStatus();
    } else if (ev.type === 'phase_changed') {
      emitStatus();
    } else if (ev.type === 'escaped') {
      soundManager.playEscapeSuccess();
      showPoliceAlert('逃走成功！手配解除（罰金なし）', 'escape', 4600);
      emitStatus();
    } else if (ev.type === 'arrested') {
      soundManager.playArrested();
      if (controlMode === 'vehicle' && activeVehicle) {
        activeVehicle.stopImmediately();
      }
      if (!ev.handledBySequence) {
        const ctx = ev.context;
        const fineMsg = ctx.wasShortfall
          ? `🚔 確保されました！ 罰金 ${formatYen(ctx.fineAmount)}（残高不足のため ${formatYen(ctx.paidAmount)} 精算・残高 ¥0）`
          : `🚔 確保されました！ 罰金 ${formatYen(ctx.fineAmount)} を精算（手配 ★${ctx.wantedLevel}）`;
        showPoliceAlert(fineMsg, 'arrest', 5200);
      }
      emitStatus();
    }
  });

  // 4-A: 街区拡張（外周道路ループ・都市公園・駅前ロータリー広場、Y = 0 統一）& 日本の街並み装飾
  const expandedWorld = buildExpandedWorld(
    scene,
    collisionWorld,
    cityEnv.asphaltMaterial,
    cityEnv.pavementMaterial,
    maxAnisotropy,
    sharedPbr,
    propImpactSystem,
  );
  const japaneseProps = buildJapaneseStreetProps(
    scene,
    collisionWorld,
    maxAnisotropy,
    cityBuilder.getSharedTemplate(
      './assets/props/japanese_inspired_vending_machines.glb',
      'props',
    ),
    sharedPbr,
    propImpactSystem,
  );
  // 5-G4b: ベイク接地影（AOデカール）＋L字側溝＋日本式マンホール＋黄色点字ブロック（5 DC / castShadow 0 / コライダー 0）
  groundDetails = buildGroundDetails(scene, maxAnisotropy, {
    sharedPbr,
    propAoAnchors: japaneseProps.getPropAoAnchors(),
  });
  for (const roadDetailMat of groundDetails.getWettableMaterials()) {
    weatherController.registerExtraRoadMaterial(roadDetailMat);
  }
  // 5-G4e: 日本らしい生活感小物（室外機28台・自販機横ゴミ箱13基・公園見切り縁石 / 3 DC / castShadow 0 / コライダー 0）
  livingStreetProps = buildLivingStreetProps(scene, maxAnisotropy, {
    sharedPbr,
    propAoAnchors: japaneseProps.getPropAoAnchors(),
    collisionWorld,
    propImpactSystem,
  });
  for (const stoneEdgingMat of livingStreetProps.getWettableMaterials()) {
    weatherController.registerExtraRoadMaterial(stoneEdgingMat);
  }
  // 5-CITY1: 全建物敷地の日本らしい舗装・境界外構（CBブロック塀＋縦格子フェンス・生垣・門柱・駐車場白線＆車止め・歩道ガードパイプ）
  const cityLotExteriors: CityLotExteriorsHandle = buildCityLotExteriors(
    scene,
    collisionWorld,
    maxAnisotropy,
    {
      sharedPbr,
      asphaltMaterial: cityEnv.asphaltMaterial,
      propImpactSystem,
    },
  );
  for (const lotWetMat of cityLotExteriors.getWettableMaterials()) {
    weatherController.registerExtraRoadMaterial(lotWetMat);
  }
  for (const lotVegMat of cityLotExteriors.getVegetationMaterials()) {
    weatherController.registerVegetationMaterial(lotVegMat);
  }
  // 5-CITY2: 日本の象徴ランドマーク＆街並みアセット（遠景富士山・コンビニ2店舗・売店2基・赤い郵便ポスト8基・桜18本・石灯籠8基・寺院＆鳥居）
  const fujiFogScratch = new THREE.Color(0xc6e2fb);
  const japaneseLandmarks: JapaneseLandmarksHandle = buildJapaneseLandmarks(
    scene,
    collisionWorld,
    maxAnisotropy,
    {
      sharedPbr,
      propImpactSystem,
      onVegetationMaterialReady: (vegMat) => {
        weatherController?.registerVegetationMaterial(vegMat);
      },
      onRoadMaterialReady: (roadMat) => {
        weatherController?.registerExtraRoadMaterial(roadMat);
      },
    },
  );
  // 5-HOME3: 2階建て高級和モダン自宅（player_home_luxury_v3.glb・靴脱ぎ・TV放映・水道・冷蔵庫・1Fトイレ・2F浴室＆洗面）＆マイガレージ
  const playerHome: PlayerHomeHandle = buildPlayerHomeAndGarage(
    scene,
    collisionWorld,
    maxAnisotropy,
    {
      sharedPbr,
      sharedDropletTexture: rainPuddles.getSharedDropletTexture(),
      onWettableMaterialReady: (homeWetMat) => {
        weatherController?.registerExtraRoadMaterial(homeWetMat);
      },
    },
  );
  for (const homeWetMat of playerHome.getWettableMaterials()) {
    weatherController.registerExtraRoadMaterial(homeWetMat);
  }
  playerHome.setNightFactor(timeOfDayController.getNightFactor());
  // 6-ISLAND3d: 元の街・さくら中央駅前ニュースビジョン（クリア前は通常お知らせ、クリア後は赤金速報＋UVスクロール）
  const cityKuroshioNewsBoard = createCityKuroshioNewsBoard(
    scene,
    collisionWorld,
    maxAnisotropy,
    sharedPbr,
  );
  cityKuroshioNewsBoard.setNightFactor(timeOfDayController.getNightFactor());

  const triggerActiveHomeGimmick = (): boolean => {
    const gimmickKind = getHomeGimmickFromPrompt(homeGarageSystem.getPromptKind());
    if (gimmickKind === 'none') return false;
    tvLiveCtxScratch.timeOfDay = timeOfDayController?.getMode() ?? 'day';
    tvLiveCtxScratch.weather = weatherController?.getMode() ?? 'sunny';
    tvLiveCtxScratch.walletBalance = walletSystem.getBalance();
    if (gimmickKind === 'tv' && vrSessionManager) {
      tvLiveCtxScratch.zfNewsHeadline = buildZeroFrontierTvBroadcast(
        vrSessionManager.getStatusSnapshot(),
      ).headline;
    }
    const res = playerHome.triggerGimmick(gimmickKind, tvLiveCtxScratch);
    if (!res) return false;
    if (res.soundEvent === 'tv_on') {
      soundManager.playTvSwitch(true);
    } else if (res.soundEvent === 'tv_off') {
      soundManager.playTvSwitch(false);
    } else if (res.soundEvent === 'fridge_open') {
      soundManager.playFridgeDoor(true);
    } else if (res.soundEvent === 'fridge_close') {
      soundManager.playFridgeDoor(false);
    } else if (res.soundEvent === 'toilet_flush') {
      soundManager.playToiletFlush();
    } else if (res.soundEvent === 'faucet_on' || res.soundEvent === 'bath_on') {
      soundManager.playTvSwitch(true);
    } else if (res.soundEvent === 'faucet_off' || res.soundEvent === 'bath_off') {
      soundManager.playTvSwitch(false);
    }
    homeGarageSystem.showToast(res.toastMessage, res.toastSubText, 'save', 2400);
    return true;
  };
  // 5-G2 / 5-F3c-1: 既存エリアのGLB差し替え＆景観リアル化（ベンチ・公園遊具空間再統合・ガソリンスタンド・遠景ビル群・道路小物抜粋）
  const g2Enhancements = buildG2GlbEnhancements(
    scene,
    collisionWorld,
    maxAnisotropy,
    {
      sharedPbr,
      propImpactSystem,
      onParkBenchesLoaded: () => {
        expandedWorld.setProceduralBenchesVisible(false);
      },
      onParkFacilityPlaced: (footprint) => {
        groundDetails?.updateParkFacilityAo(footprint);
      },
      onParkPlaygroundsReady: (anchors) => {
        playgroundPlaySystem.setAnchors(anchors);
      },
    },
  );
  const initialPlaygroundAnchors = g2Enhancements.getParkPlaygroundAnchors();
  if (initialPlaygroundAnchors.length > 0) {
    playgroundPlaySystem.setAnchors(initialPlaygroundAnchors);
  }
  // 5-G2b: 公園芝生PBR・多層アルファ葉カード樹木・最適化草GLBの天候連動およびInstanced配置
  weatherController.registerVegetationMaterial(expandedWorld.grassMaterial);
  for (const vegMat of japaneseProps.getVegetationMaterials()) {
    weatherController.registerVegetationMaterial(vegMat);
  }
  const g2bGrass = buildG2bOptimizedGlbGrass(
    scene,
    japaneseProps.getTreePlacements(),
    maxAnisotropy,
    (grassMat) => {
      weatherController?.registerVegetationMaterial(grassMat);
    },
  );
  // 5-G3a: 西側「新都心・商業エリア」(ccity_building_set_1_opt.glb 等身大拡張・接続道路・建物OBB・昼夜発光・ミニマップ)
  const westNewTown = buildWestNewTown(
    scene,
    collisionWorld,
    cityEnv.asphaltMaterial,
    cityEnv.pavementMaterial,
    maxAnisotropy,
    {
      sharedPbr,
      propImpactSystem,
      onRoadMaterialReady: (roadMat) => {
        weatherController?.registerExtraRoadMaterial(roadMat);
      },
      onVehicleObjectReady: (vehObj) => {
        weatherController?.registerVehicleObject(vehObj);
      },
      onLoaded: () => {
        emitStatus();
      },
    },
  );
  // 5-G3b: 東側「日本商店街エリア」(japan_street_opt.glb 等身大拡張・接続道路・建物/塀/電柱OBB・昼夜＆天候・ミニマップ)
  const eastJapanStreet = buildEastJapanStreet(
    scene,
    collisionWorld,
    cityEnv.asphaltMaterial,
    cityEnv.pavementMaterial,
    maxAnisotropy,
    {
      sharedPbr,
      propImpactSystem,
      onRoadMaterialReady: (roadMat) => {
        weatherController?.registerExtraRoadMaterial(roadMat);
      },
      onVegetationMaterialReady: (vegMat) => {
        weatherController?.registerVegetationMaterial(vegMat);
      },
      onLoaded: () => {
        emitStatus();
      },
    },
  );

  // PHASE 6-TRAIN1a: 既存市街地の中央駅（竹芝線ホーム・南外周道路外側歩道直結）＆遅延ロード竹芝エリアコントローラ
  const cityTrainStation: TrainStationHandle = buildTrainStationInstance(
    scene,
    collisionWorld,
    CITY_TRAIN_STATION_SPEC,
    maxAnisotropy,
    {
      sharedPbr,
      onReady: () => {
        emitStatus();
      },
    },
  );
  cityTrainStation.setNightFactor(timeOfDayController.getNightFactor());

  // PHASE 6-BAYSIDE1 / 6-ISLAND1a: 竹芝ベイサイド・しおかぜじま（初回渡航時にのみ遅延構築）
  takeshibaArea = createTakeshibaAreaController(scene, maxAnisotropy, {
    sharedPbr,
  });
  islandArea = createIslandAreaController(scene, maxAnisotropy, {
    sharedPbr,
  });

  // PHASE 6-TRAIN1b: 乗車中の明るい通勤電車内＆車窓 3D ビュー（初回乗車時に遅延初期化・非乗車時 0 DC）
  const trainCabinView = createTrainCabinViewController();
  const trainCameraFocusScratch = new THREE.Vector3();
  // PHASE 6-BAYSIDE2: 東京湾遊覧船クルーズ用ゼロアロケーションカメラ・船体座標スクラッチ
  const cruiseCamPosScratch = new THREE.Vector3();
  const cruiseCamLookScratch = new THREE.Vector3();
  const cruiseShipPosScratch = new THREE.Vector3();
  const takeshibaNpcColScratch: TakeshibaNpcCollisionOut = {
    x: 0,
    z: 0,
    collided: false,
  };
  const islandNpcColScratch: IslandNpcCollisionOut = {
    x: 0,
    z: 0,
    collided: false,
  };
  const crowdNpcColScratch: CrowdNpcCollisionResult = {
    x: 0,
    z: 0,
    collided: false,
  };
  const islandShoreClampScratch: IslandShoreClampResult = {
    x: 0,
    z: 0,
    clamped: false,
  };
  let lastIslandShoreToastMs = -1e9;
  let islandShoreToastPending = false;

  const inputManager = new InputManager(canvas);

  // エリア切替時の共有常駐オブジェクト判定（空・天候・太陽・照明・プレイヤー・群衆NPC・竹芝ルート・島ルート）
  const SHARED_SCENE_OBJECT_NAMES = new Set<string>([
    'TimeOfDaySkyDome',
    'TimeOfDaySunGlow',
    'WeatherRainParticles',
    'PlayerWetDripParticles',
    CROWD_NPC_ROOT_NAME,
    BUDDY_KACCHO_ROOT_NAME,
    TAKESHIBA_ROOT_NAME,
    ISLAND_ROOT_NAME,
    VR_STAGE_CONFIG.rootName,
  ]);
  const getCrowdGroundHeight = (x: number, z: number): number =>
    getActiveCollisionWorld().getGroundHeight(x, z);
  const crowdPlayerVehicleThreat = {
    x: 0,
    z: 0,
    vx: 0,
    vz: 0,
    speedMs: 0,
    radius: 1.8,
  };
  const crowdVehicleThreatsScratch: CrowdVehicleThreat[] = [];
  const savedCityObjectVisibility = new WeakMap<THREE.Object3D, boolean>();
  const hiddenCityObjects: THREE.Object3D[] = [];

  const isSharedAcrossAreas = (obj: THREE.Object3D): boolean => {
    if (
      obj === hemiLight ||
      obj === dirLight ||
      obj === dirLight.target ||
      obj === playerHeadlightSpot ||
      obj === playerHeadlightSpot.target ||
      (loadedPlayer !== null && obj === loadedPlayer.root) ||
      (takeshibaArea !== null && obj === takeshibaArea.root) ||
      (islandArea !== null && obj === islandArea.root) ||
      (vrStageEnv !== null && obj === vrStageEnv.root)
    ) {
      return true;
    }
    return SHARED_SCENE_OBJECT_NAMES.has(obj.name);
  };

  const enforceTakeshibaCityHidden = (): void => {
    const children = scene.children;
    for (let i = 0; i < children.length; i += 1) {
      const child = children[i];
      if (isSharedAcrossAreas(child)) continue;
      if (!savedCityObjectVisibility.has(child)) {
        savedCityObjectVisibility.set(child, child.visible);
        hiddenCityObjects.push(child);
      }
      if (child.visible) {
        child.visible = false;
      }
    }
  };

  const exitIslandBinocularsInternal = (playSe: boolean): boolean => {
    if (!islandBinocularsActive) return false;
    islandBinocularsActive = false;
    islandBinocularsZoom = 1;
    islandBinocularsLandmark = null;
    kuroshioBinoHoldSec = 0;
    kuroshioBinoTickCooldownSec = 0;
    kuroshioBinoLockSnap = {
      mode: 'none',
      progress01: 0,
      badgeLabel: '',
      message: '',
      subMessage: '',
    };
    camera.fov = BINOCULAR_DEFAULT_TPS_FOV_DEG;
    camera.updateProjectionMatrix();
    islandArea?.setBinocularsVisible(true);
    islandArea?.setBinocularsHeadAim(
      ISLAND_BINOCULARS_SPEC.initialLookYaw,
      ISLAND_BINOCULARS_SPEC.initialLookPitch,
    );
    if (playerController) {
      playerController.setVisible(true);
      playerController.getPosition(playerPos);
      focusPos.copy(playerPos);
      tpsCamera.alignBehind(playerController.getYaw());
    }
    inputManager.clearAllInputs();
    if (playSe) {
      soundManager.playBinocularsToggle(false);
    }
    return true;
  };

  const returnIslandWatercraftToPierInternal = (
    teleportPlayerToPier: boolean,
    playSe: boolean,
  ): boolean => {
    const wasActive =
      islandWatercraftSim.active ||
      islandWatercraftMenuOpen ||
      islandWatercraftResult !== null ||
      islandWatercraftSharkGameOver !== null;
    const wasRiding = islandWatercraftSim.active;
    islandWatercraftSim.active = false;
    islandWatercraftSim.finished = false;
    islandWatercraftSim.isBoosting = false;
    islandWatercraftSim.isDrifting = false;
    islandWatercraftSim.throttle = 0;
    islandWatercraftSim.vx = 0;
    islandWatercraftSim.vz = 0;
    islandWatercraftSim.forwardSpeed = 0;
    islandWatercraftSim.speedKmh = 0;
    islandWatercraftSim.sharkWarningLevel = 0;
    islandWatercraftSim.sharkThreatStage = 'none';
    islandWatercraftSim.sharkAttackGauge = 0;
    islandWatercraftSim.sharkDangerEntered = false;
    islandWatercraftSim.sharkEscapeCooldownSec = 0;
    islandWatercraftSim.sharkGraceSec = 0;
    islandWatercraftSim.sharkAttackPhase = 'none';
    islandWatercraftSim.sharkAttackReason = null;
    islandWatercraftSim.sharkAttackTimerSec = 0;
    islandWatercraftSim.nearDockReturn = false;
    resetWatercraftJumpState(islandWatercraftSim);
    islandWatercraftMenuOpen = false;
    islandWatercraftResult = null;
    islandWatercraftSharkGameOver = null;
    islandWatercraftSharkWarnPulseTimerSec = 0;
    kuroshioSharkSurgeTimerSec = 0;
    islandWatercraftCamYawOffset = 0;
    islandWatercraftCamFov = BINOCULAR_DEFAULT_TPS_FOV_DEG;

    soundManager.stopWatercraftAudio();
    islandArea?.setSharkWatercraftContext(false, 0, 0, 0, 0, false);
    islandArea?.resetSharkPatrol();
    islandArea?.clearWatercraftSpray();
    islandArea?.syncKuroshioMysteryState(
      kuroshioMysterySave.stage,
      kuroshioMysterySave.foundFragments,
      kuroshioMysterySave.clearedBuoyIds,
      false,
    );

    if (wasRiding) {
      camera.fov = BINOCULAR_DEFAULT_TPS_FOV_DEG;
      camera.updateProjectionMatrix();
      if (playerController) {
        if (teleportPlayerToPier) {
          playerController.exitBikeRide(
            scene,
            ISLAND_WATERCRAFT_DOCK_SPEC.returnPierX,
            ISLAND_WATERCRAFT_DOCK_SPEC.returnPierY,
            ISLAND_WATERCRAFT_DOCK_SPEC.returnPierZ,
            ISLAND_WATERCRAFT_DOCK_SPEC.returnPierYaw,
          );
          playerController.getPosition(playerPos);
          focusPos.copy(playerPos);
          tpsCamera.alignBehind(ISLAND_WATERCRAFT_DOCK_SPEC.returnPierYaw);
        } else {
          playerController.exitBikeRide(
            scene,
            playerPos.x,
            playerPos.y,
            playerPos.z,
            playerController.getYaw(),
          );
        }
      }
      islandArea?.syncWatercraftVisuals(0, islandWatercraftSim, camera.quaternion);
      inputManager.clearAllInputs();
      if (playSe) {
        soundManager.playDialogueUiSe('close');
      }
    }
    return wasActive;
  };

  const openIslandWatercraftMenuInternal = (): boolean => {
    if (
      activeWorldArea !== 'island' ||
      !playerController ||
      controlMode !== 'foot' ||
      baysideCruiseSystem.isCruiseActive() ||
      islandBinocularsActive ||
      islandTreasureBookOpen ||
      islandDiscoveryCard !== null ||
      kuroshioNotebookOpen ||
      kuroshioEventModal !== null ||
      npcDialogueSession.isActive()
    ) {
      return false;
    }
    if (streetLifeSystem.isSittingOnBench()) {
      streetLifeSystem.exitBench();
    }
    islandWatercraftResult = null;
    islandWatercraftMenuOpen = true;
    inputManager.clearAllInputs();
    soundManager.playDialogueUiSe('open');
    return true;
  };

  const startIslandWatercraftModeInternal = (mode: WatercraftModeId): boolean => {
    if (
      activeWorldArea !== 'island' ||
      !playerController ||
      !islandArea ||
      baysideCruiseSystem.isCruiseActive()
    ) {
      return false;
    }
    exitIslandBinocularsInternal(false);
    if (streetLifeSystem.isSittingOnBench()) {
      streetLifeSystem.exitBench();
    }
    closeNpcDialogueInternal(false);
    islandTreasureBookOpen = false;
    islandDiscoveryCard = null;
    islandWatercraftMenuOpen = false;
    islandWatercraftResult = null;
    islandWatercraftSharkGameOver = null;
    islandWatercraftSharkWarnPulseTimerSec = 0;
    kuroshioSharkSurgeTimerSec = 0;
    islandNearbyWatercraftDock = false;
    islandNearbyTreasureId = null;
    islandNearbyBinoculars = false;
    islandArea.setTreasureSparkleTarget(null);

    resetWatercraftForMode(islandWatercraftSim, mode);
    islandArea.syncKuroshioMysteryState(
      kuroshioMysterySave.stage,
      kuroshioMysterySave.foundFragments,
      kuroshioMysterySave.clearedBuoyIds,
      WATERCRAFT_COURSES[mode].isChallenge,
    );
    islandArea.resetSharkPatrol();
    islandArea.clearWatercraftSpray();
    islandArea.setSharkWatercraftContext(
      true,
      islandWatercraftSim.x,
      islandWatercraftSim.z,
      0,
      0,
      false,
    );
    islandWatercraftCamYawOffset = 0;
    islandWatercraftCamFov = BINOCULAR_DEFAULT_TPS_FOV_DEG;
    islandWatercraftHudEmitAccumSec = 0;

    const riderAnchor = islandArea.getWatercraftRiderAnchor();
    if (riderAnchor) {
      playerController.enterBikeRide(
        riderAnchor,
        ISLAND_WATERCRAFT_DOCK_SPEC.riderOffsetY,
        ISLAND_WATERCRAFT_DOCK_SPEC.riderOffsetZ,
        ISLAND_WATERCRAFT_DOCK_SPEC.riderForwardLeanRad,
        'Driving',
      );
      playerController.updateRidingAnimation(0);
    }
    islandArea.triggerWatercraftSplash(0.85);
    camera.fov = BINOCULAR_DEFAULT_TPS_FOV_DEG;
    camera.updateProjectionMatrix();
    camera.position.set(
      islandWatercraftSim.x - Math.sin(islandWatercraftSim.yaw) * 6.8,
      islandWatercraftSim.y + 2.6,
      islandWatercraftSim.z - Math.cos(islandWatercraftSim.yaw) * 6.8,
    );
    camera.lookAt(
      islandWatercraftSim.x + Math.sin(islandWatercraftSim.yaw) * 6.0,
      islandWatercraftSim.y + 1.25,
      islandWatercraftSim.z + Math.cos(islandWatercraftSim.yaw) * 6.0,
    );
    islandArea.syncWatercraftVisuals(0, islandWatercraftSim, camera.quaternion);
    inputManager.clearAllInputs();
    soundManager.updateFootsteps(0, false, 0, false);
    soundManager.playWatercraftBoostIgnite();

    const course = WATERCRAFT_COURSES[mode];
    baysideCruiseSystem.showToast(
      `🚤 ${course.title} スタート！`,
      course.isChallenge
        ? `リングを ${course.rings.length}こ くぐろう！ Shift/BOOSTで ターボ！`
        : 'しおかぜじまの うみを じゆうに はしろう！',
      'info',
      2800,
    );
    return true;
  };

  const inspectNearbyIslandTreasureInternal = (): boolean => {
    if (
      activeWorldArea !== 'island' ||
      !playerController ||
      controlMode !== 'foot' ||
      streetLifeSystem.isSittingOnBench() ||
      baysideCruiseSystem.isCruiseActive() ||
      islandBinocularsActive ||
      islandWatercraftSim.active ||
      islandWatercraftMenuOpen ||
      islandTreasureBookOpen ||
      islandDiscoveryCard !== null ||
      kuroshioNotebookOpen ||
      kuroshioEventModal !== null ||
      npcDialogueSession.isActive()
    ) {
      return false;
    }
    playerController.getPosition(playerPos);
    const nearby = findNearbyInspectableTreasure(
      playerPos.x,
      playerPos.z,
      islandTreasureState.discoveredIds,
    );
    if (!nearby) return false;
    const outcome = discoverIslandTreasure(islandTreasureState, nearby.id);
    if (!outcome.newlyDiscovered || !outcome.treasure) return false;
    islandTreasureState = outcome.nextState;
    islandArea?.setDiscoveredTreasureIds(islandTreasureState.discoveredIds);
    islandArea?.triggerTreasureDiscoveryEffect(outcome.treasure.id);
    islandArea?.setTreasureSparkleTarget(null);
    walletSystem.addBonus(outcome.totalRewardYen);
    soundManager.playTreasureDiscoveryFanfare(
      outcome.treasure.isGrandPrize,
      outcome.justCompletedAll,
    );
    buddyManager?.notifyTreasureFound();
    islandDiscoveryCard = {
      id: outcome.treasure.id,
      icon: outcome.treasure.icon,
      name: outcome.treasure.name,
      spotLabel: outcome.treasure.spotLabel,
      description: outcome.treasure.shortDescription,
      rewardYen: outcome.itemRewardYen,
      completionBonusYen: outcome.completionBonusYen,
      justCompletedAll: outcome.justCompletedAll,
      isGrandPrize: outcome.treasure.isGrandPrize,
    };
    islandNearbyTreasureId = null;
    islandNearbyTreasureName = '';
    islandNearbyTreasureVerb = '';
    homeGarageSystem.saveProgressionImmediate(
      timeOfDayController?.getMode() ?? 'day',
      weatherController?.getMode() ?? 'sunny',
      coinSystem.getStatus().totalCollected,
    );
    refreshTitleSaveSummary();
    inputManager.clearAllInputs();
    return true;
  };

  const saveIslandFishingImmediate = (): void => {
    homeGarageSystem.saveProgressionImmediate(
      timeOfDayController?.getMode() ?? 'day',
      weatherController?.getMode() ?? 'sunny',
      coinSystem.getStatus().totalCollected,
    );
    refreshTitleSaveSummary();
  };

  const exitIslandFishingInternal = (showToast: boolean): void => {
    if (!islandFishingSim.active && islandFishingModalTab === 'none') return;
    const wasActive = islandFishingSim.active;
    islandFishingSim.active = false;
    islandFishingSim.pendingCatch = null;
    islandFishingSim.revealInfo = null;
    islandFishingSim.sharkThrillActive = false;
    islandFishingTouchAimDir = 0;
    islandFishingTouchActionHeld = false;
    islandFishingPrevActionHeld = false;
    islandFishingActionTapQueued = false;
    islandFishingRevealHandled = false;
    kuroshioPendingAct3ModalAfterReveal = false;
    islandArea?.hideFishingCatchReveal();
    islandArea?.setFishingHiddenSpotMarker(null);
    if (wasActive && playerController) {
      playerController.exitFishingPose();
      playerController.getPosition(islandFishingPlayerPosScratch);
      tpsCamera.snapToTarget(
        islandFishingPlayerPosScratch,
        playerController.getYaw(),
        islandFishingPlayerPosScratch.y,
      );
      camera.fov = BINOCULAR_DEFAULT_TPS_FOV_DEG;
      camera.updateProjectionMatrix();
      inputManager.clearAllInputs();
    }
    if (wasActive && showToast) {
      baysideCruiseSystem.showToast(
        '🎣 つりを やめたよ',
        'また いつでも つりスポット で どうぞ！',
        'info',
        2000,
      );
    }
  };

  const openIslandFishingModalInternal = (
    tab: Exclude<FishingModalTab, 'none'>,
  ): boolean => {
    if (
      activeWorldArea !== 'island' ||
      baysideCruiseSystem.isCruiseActive() ||
      islandBinocularsActive ||
      islandWatercraftSim.active
    ) {
      return false;
    }
    if (islandFishingSim.active) {
      exitIslandFishingInternal(false);
    }
    islandFishingModalTab = tab;
    islandTreasureBookOpen = false;
    islandDiscoveryCard = null;
    islandWatercraftMenuOpen = false;
    closeNpcDialogueInternal(false);
    inputManager.clearAllInputs();
    return true;
  };

  const startIslandFishingAtSpotInternal = (spotId: FishingSpotId): boolean => {
    if (
      activeWorldArea !== 'island' ||
      !playerController ||
      controlMode !== 'foot' ||
      baysideCruiseSystem.isCruiseActive() ||
      islandBinocularsActive ||
      islandWatercraftSim.active ||
      islandWatercraftMenuOpen ||
      islandTreasureBookOpen ||
      islandDiscoveryCard !== null ||
      kuroshioNotebookOpen ||
      kuroshioEventModal !== null ||
      npcDialogueSession.isActive()
    ) {
      return false;
    }
    const rodId = resolveActiveFishingRodId(
      islandFishingSave,
      islandFishingSessionRentalRodId,
    );
    if (!rodId) {
      islandFishingModalTab = 'shop';
      baysideCruiseSystem.showToast(
        '🎣 さお を かりる か かってね！',
        'おためし たけざお は むりょう で かりられるよ',
        'warn',
        3200,
      );
      return true;
    }
    const baitId = islandFishingSave.equippedBaitId;
    if (islandFishingSave.baits[baitId] <= 0) {
      // 他に残っているエサがあれば自動切替
      if (islandFishingSave.baits.isomi > 0) {
        islandFishingSave.equippedBaitId = 'isomi';
      } else if (islandFishingSave.baits.okiami > 0) {
        islandFishingSave.equippedBaitId = 'okiami';
      } else if (islandFishingSave.baits.metal_jig > 0) {
        islandFishingSave.equippedBaitId = 'metal_jig';
      } else {
        islandFishingModalTab = 'shop';
        baysideCruiseSystem.showToast(
          '🪱 エサ が ないよ！',
          'つりぐや で イソメ・オキアミ・ジグ を かってね',
          'warn',
          3200,
        );
        return true;
      }
    }

    if (streetLifeSystem.isSittingOnBench()) {
      streetLifeSystem.exitBench();
    }
    islandFishingModalTab = 'none';
    const spot = findFishingSpotDef(spotId);
    const activeCw = getActiveCollisionWorld();
    const gy = activeCw.getGroundHeight(spot.standX, spot.standZ);
    playerController.teleportTo(spot.standX, gy, spot.standZ, spot.facingYaw);
    playerController.getPosition(playerPos);
    islandArea?.hideFishingCatchReveal();
    islandArea?.setFishingHiddenSpotMarker(spotId);
    islandFishingRevealHandled = false;
    islandFishingTouchAimDir = 0;
    islandFishingTouchActionHeld = false;
    islandFishingPrevActionHeld = false;
    islandFishingActionTapQueued = false;
    beginFishingAtSpot(
      islandFishingSim,
      spotId,
      rodId,
      islandFishingSave.equippedBaitId,
    );
    inputManager.clearAllInputs();
    soundManager.updateFootsteps(0, false, 0, false);
    baysideCruiseSystem.showToast(
      `🎣 ${spot.hiraganaLabel}`,
      'ながおし で パワー を きめて なげよう！',
      'info',
      1500,
    );
    return true;
  };

  const persistKuroshioSaveImmediate = (): void => {
    homeGarageSystem.saveProgressionImmediate(
      timeOfDayController?.getMode() ?? 'day',
      weatherController?.getMode() ?? 'sunny',
      coinSystem.getStatus().totalCollected,
    );
  };

  const syncKuroshioVisualsState = (): void => {
    const isCompleted = kuroshioMysterySave.stage === 'completed';
    const hideBuoysForChallenge =
      islandWatercraftSim.active &&
      WATERCRAFT_COURSES[islandWatercraftSim.mode].isChallenge;
    islandArea?.syncKuroshioMysteryState(
      kuroshioMysterySave.stage,
      kuroshioMysterySave.foundFragments,
      kuroshioMysterySave.clearedBuoyIds,
      hideBuoysForChallenge,
    );
    islandArea?.setWatercraftGoldSkin(
      kuroshioMysterySave.compassUnlocked &&
        kuroshioMysterySave.watercraftGoldSkin,
    );
    playerHome.setKuroshioCompleted(isCompleted);
    takeshibaArea?.setKuroshioCompleted(isCompleted);
    cityKuroshioNewsBoard.setCompleted(isCompleted);
  };
  syncKuroshioVisualsState();

  const openKuroshioCaptainWillInternal = (fromCinematic: boolean): void => {
    kuroshioEventModal = {
      kind: 'captain_will',
      badge: KUROSHIO_CAPTAIN_WILL_CONTENT.badge,
      title: KUROSHIO_CAPTAIN_WILL_CONTENT.title,
      subtitle: KUROSHIO_CAPTAIN_WILL_CONTENT.subtitle,
      bodyLines: [
        ...KUROSHIO_CAPTAIN_WILL_CONTENT.bodyLines,
        KUROSHIO_CAPTAIN_WILL_CONTENT.signature,
      ],
      primaryActionLabel: fromCinematic
        ? '📰 つぎへ（しんぶん ごうがい へ！）'
        : '📰 東京ベイ新聞・号外 を よむ',
      nextAction: 'open_newspaper',
      openNotebookHint: !fromCinematic,
    };
    inputManager.clearAllInputs();
  };

  const clearKuroshioToast = (emitIfChanged = false): void => {
    if (kuroshioToastTimeoutId !== null) {
      window.clearTimeout(kuroshioToastTimeoutId);
      kuroshioToastTimeoutId = null;
    }
    const hadToast =
      kuroshioToastMessage !== null || kuroshioToastTimerSec > 0;
    kuroshioToastMessage = null;
    kuroshioToastTimerSec = 0;
    if (hadToast && emitIfChanged && !isDisposed) {
      emitStatusSafe?.();
    }
  };

  const showKuroshioToast = (msg: string, durationSec = 2.8): void => {
    const safeDurationSec =
      Number.isFinite(durationSec) && durationSec > 0.2 ? durationSec : 2.8;
    if (kuroshioToastTimeoutId !== null) {
      window.clearTimeout(kuroshioToastTimeoutId);
      kuroshioToastTimeoutId = null;
    }
    kuroshioToastMessage = msg;
    kuroshioToastTimerSec = safeDurationSec;
    kuroshioToastTimeoutId = window.setTimeout(() => {
      kuroshioToastTimeoutId = null;
      clearKuroshioToast(true);
    }, Math.round(safeDurationSec * 1000));
  };

  const openKuroshioAct3DecodedModalInternal = (): void => {
    kuroshioPendingAct3ModalAfterReveal = false;
    kuroshioEventModal = {
      kind: 'act3_decoded',
      badge: '✨ だい3まく クリア！',
      title: KUROSHIO_ACT3_SCROLL_CONTENT.title,
      subtitle: KUROSHIO_ACT3_SCROLL_CONTENT.subtitle,
      bodyLines: [...KUROSHIO_ACT3_SCROLL_CONTENT.bodyLines],
      cipherTitle: KUROSHIO_ACT3_SCROLL_CONTENT.cipherTitle,
      cipherLines: [...KUROSHIO_ACT3_SCROLL_CONTENT.cipherLines],
      fragmentId: 'shiome',
      openNotebookHint: true,
    };
    inputManager.clearAllInputs();
  };

  const openKuroshioPrologueEventInternal = (): void => {
    const res = startKuroshioPrologue(kuroshioMysterySave);
    kuroshioMysterySave = res.nextState;
    if (res.startedNow) {
      persistKuroshioSaveImmediate();
      syncKuroshioVisualsState();
    }
    const guide = getKuroshioStageGuide(kuroshioMysterySave.stage);
    kuroshioEventModal = {
      kind: 'prologue',
      badge: res.startedNow ? '📜 じょしょう かいし！' : '📜 150ねんまえ の きろく',
      title: KUROSHIO_PROLOGUE_CONTENT.title,
      subtitle: KUROSHIO_PROLOGUE_CONTENT.subtitle,
      bodyLines: [...KUROSHIO_PROLOGUE_CONTENT.bodyLines],
      cipherTitle: KUROSHIO_PROLOGUE_CONTENT.cipherTitle,
      cipherLines: [...KUROSHIO_PROLOGUE_CONTENT.cipherLines],
      openNotebookHint: true,
    };
    if (res.startedNow) {
      showKuroshioToast(`📖『くろしお の ぼうけん てちょう』が かいほう！（${guide.actBadge}）`, 4.2);
    }
    inputManager.clearAllInputs();
    soundManager.playKuroshioDiscoverySe('prologue');
  };

  const openKuroshioTvNewsInternal = (): boolean => {
    kuroshioTvNewsOpen = true;
    kuroshioTvNewsSceneIndex = 0;
    tvLiveCtxScratch.timeOfDay = timeOfDayController?.getMode() ?? 'day';
    tvLiveCtxScratch.weather = weatherController?.getMode() ?? 'sunny';
    tvLiveCtxScratch.walletBalance = walletSystem.getBalance();
    tvLiveCtxScratch.kuroshioCompleted =
      kuroshioMysterySave.stage === 'completed';
    if (vrSessionManager) {
      tvLiveCtxScratch.zfNewsHeadline = buildZeroFrontierTvBroadcast(
        vrSessionManager.getStatusSnapshot(),
      ).headline;
    }
    playerHome.setTvChannel(2, tvLiveCtxScratch);
    inputManager.clearAllInputs();
    soundManager.updateFootsteps(0, false, 0, false);
    soundManager.playTvSwitch(true);
    soundManager.playTvNewsJingle('open');
    return true;
  };

  const openHomeKuroshioDisplayModalInternal = (): boolean => {
    if (kuroshioMysterySave.stage !== 'completed') return false;
    kuroshioEventModal = {
      kind: 'home_display',
      badge: '🏛️ 東京湾歴史博物館 寄贈',
      title: 'そうかい の らしんばん ＆ ごうがい',
      subtitle: 'しおかぜじま 世紀の大発見・記念展示',
      bodyLines: [
        '博物館から おくられた『そうかいの らしんばん』と『とうきょうベイ しんぶん ごうがい』だ！',
        '150ねんまえ の『くろしおごう』の しんじつ を ときあかした、ぼくだけの えいえん の たからもの。',
        'いつでも ここから『とうきょうベイ しんぶん・ごうがい』や『ぼうけん の きろく』を みかえせるよ！',
      ],
      primaryActionLabel: '📰 東京ベイ新聞・号外 を よむ',
      nextAction: 'open_newspaper',
      openNotebookHint: true,
    };
    inputManager.clearAllInputs();
    soundManager.updateFootsteps(0, false, 0, false);
    soundManager.playDialogueUiSe('open');
    return true;
  };

  const interactNearbyKuroshioObjectInternal = (): boolean => {
    if (
      controlMode !== 'foot' ||
      !playerController ||
      streetLifeSystem.isSittingOnBench() ||
      baysideCruiseSystem.isCruiseActive() ||
      islandBinocularsActive ||
      islandWatercraftSim.active ||
      islandWatercraftMenuOpen ||
      islandFishingSim.active ||
      islandFishingModalTab !== 'none' ||
      islandTreasureBookOpen ||
      islandDiscoveryCard !== null ||
      kuroshioNotebookOpen ||
      kuroshioPuzzleOpen ||
      kuroshioUnlockCinematicActive ||
      kuroshioNewspaperOpen ||
      kuroshioTvNewsOpen ||
      kuroshioEventModal !== null ||
      npcDialogueSession.isActive()
    ) {
      return false;
    }

    if (activeWorldArea === 'takeshiba' || activeWorldArea === 'city') {
      const boardNear = findNearbyWorldKuroshioBoard(
        activeWorldArea,
        kuroshioMysterySave.stage,
        playerPos.x,
        playerPos.z,
      );
      if (boardNear.kind === 'none') return false;
      kuroshioNewspaperOpen = true;
      kuroshioNewspaperAnimateSpin = false;
      inputManager.clearAllInputs();
      soundManager.updateFootsteps(0, false, 0, false);
      soundManager.playDialogueUiSe('open');
      return true;
    }

    if (activeWorldArea !== 'island') return false;

    const nearby = findNearbyKuroshioInteractable(
      playerPos.x,
      playerPos.z,
      kuroshioMysterySave.stage,
    );
    if (nearby.kind === 'none') return false;

    if (nearby.kind === 'prologue_stand') {
      if (kuroshioMysterySave.stage === 'completed') {
        kuroshioNewspaperOpen = true;
        kuroshioNewspaperAnimateSpin = false;
        inputManager.clearAllInputs();
        soundManager.playDialogueUiSe('open');
        return true;
      }
      openKuroshioPrologueEventInternal();
      return true;
    }

    if (nearby.kind === 'forest_stone') {
      const isNight =
        (timeOfDayController?.getMode() ?? 'day') === 'night' ||
        (timeOfDayController?.getNightFactor() ?? 0) >=
          KUROSHIO_NIGHT_FACTOR_THRESHOLD;
      const out = inspectKuroshioForestStone(kuroshioMysterySave, isNight);
      kuroshioMysterySave = out.nextState;
      if (out.outcome === 'decoded_now') {
        persistKuroshioSaveImmediate();
        syncKuroshioVisualsState();
        showKuroshioToast('🌊 れきし だんぺん ①『嵐』を てちょう に きろく！', 4.5);
        soundManager.playKuroshioDiscoverySe('act1_decode');
      } else {
        soundManager.playKuroshioDiscoverySe('stone_day');
      }
      kuroshioEventModal = {
        kind: out.outcome === 'decoded_now' ? 'act1_decoded' : 'forest_stone_hint',
        badge:
          out.outcome === 'decoded_now'
            ? '✨ だい1まく クリア！'
            : out.outcome === 'already_decoded'
              ? '🌊 かいどくずみ'
              : '🪨 ふるい せきひ',
        title: out.title,
        subtitle: out.subtitle,
        bodyLines: [...out.bodyLines],
        ...(out.cipherTitle ? { cipherTitle: out.cipherTitle } : {}),
        ...(out.cipherLines ? { cipherLines: [...out.cipherLines] } : {}),
        ...(out.outcome === 'decoded_now' || out.outcome === 'already_decoded'
          ? { fragmentId: 'arashi' as KuroshioFragmentId }
          : {}),
        openNotebookHint: out.outcome === 'decoded_now',
      };
      inputManager.clearAllInputs();
      return true;
    }

    if (nearby.kind === 'cove_vault') {
      if (kuroshioMysterySave.stage === 'final_vault') {
        kuroshioPuzzleOpen = true;
        inputManager.clearAllInputs();
        soundManager.playDialogueUiSe('open');
        return true;
      }
      if (kuroshioMysterySave.stage === 'completed') {
        openKuroshioCaptainWillInternal(false);
        soundManager.playKuroshioDiscoverySe('vault');
        return true;
      }
      const msg = getKuroshioVaultInspectionMessage(kuroshioMysterySave);
      kuroshioEventModal = {
        kind: 'cove_vault_status',
        badge: `⚓ もんしょう ${msg.foundCount} / ${msg.totalCount}`,
        title: msg.title,
        subtitle: msg.subtitle,
        bodyLines: [...msg.bodyLines],
        openNotebookHint: true,
      };
      inputManager.clearAllInputs();
      soundManager.playKuroshioDiscoverySe('vault');
      return true;
    }

    return false;
  };

  const KUROSHIO_CHOICE_TO_CLUE: Readonly<Record<string, string>> = {
    kuroshio_clue_guide: 'clue_guide_ledger',
    kuroshio_clue_beach: 'clue_beach_wreck',
    kuroshio_clue_forest: 'clue_forest_glow',
    kuroshio_clue_fishing: 'clue_fishing_rock',
    kuroshio_clue_bottle: 'clue_fishing_bottle',
  };

  const handleKuroshioDialogueChoiceId = (choiceId: string): void => {
    const clueId = KUROSHIO_CHOICE_TO_CLUE[choiceId];
    if (!clueId) return;
    const res = recordKuroshioClue(kuroshioMysterySave, clueId);
    kuroshioMysterySave = res.nextState;
    if (res.addedNow && res.clue) {
      persistKuroshioSaveImmediate();
      showKuroshioToast(`📝 しょうげん メモ きろく：${res.clue.title}`, 4.0);
      soundManager.playKuroshioDiscoverySe('clue');
      buddyManager?.notifyMysteryProgress(kuroshioMysterySave.stage, false);
    }
    if (choiceId === 'kuroshio_clue_guide' && kuroshioMysterySave.stage === 'not_started') {
      kuroshioPendingPrologueAfterDialogue = true;
    }
  };

  const flushPendingKuroshioPrologueFromDialogue = (): void => {
    if (!kuroshioPendingPrologueAfterDialogue) return;
    kuroshioPendingPrologueAfterDialogue = false;
    if (activeWorldArea === 'island' && kuroshioMysterySave.stage === 'not_started') {
      openKuroshioPrologueEventInternal();
    }
  };

  const resetIslandPlayTransient = (): void => {
    exitIslandBinocularsInternal(false);
    returnIslandWatercraftToPierInternal(false, false);
    exitIslandFishingInternal(false);
    islandArea?.setFishingHiddenSpotMarker(null);
    islandFishingModalTab = 'none';
    islandFishingNearbyKind = 'none';
    islandFishingNearbySpotId = null;
    islandFishingNearbySpotLabel = '';
    islandTreasureBookOpen = false;
    islandDiscoveryCard = null;
    islandNearbyTreasureId = null;
    islandNearbyTreasureName = '';
    islandNearbyTreasureVerb = '';
    islandNearbyBinoculars = false;
    islandNearbyWatercraftDock = false;
    islandTreasureSonarTimerSec = 0;
    kuroshioNotebookOpen = false;
    kuroshioPuzzleOpen = false;
    kuroshioUnlockCinematicActive = false;
    kuroshioUnlockCinematicElapsedSec = 0;
    kuroshioCinematicCueLocks = false;
    kuroshioCinematicCueDoors = false;
    kuroshioCinematicCueFanfare = false;
    kuroshioNewspaperOpen = false;
    kuroshioNewspaperAnimateSpin = false;
    kuroshioTvNewsOpen = false;
    kuroshioTvNewsSceneIndex = 0;
    kuroshioPendingTickerAfterNewspaper = false;
    kuroshioEventModal = null;
    kuroshioNearbyKind = 'none';
    kuroshioNearbyLabel = '';
    kuroshioNearbyVerb = '';
    clearKuroshioToast(false);
    kuroshioPendingPrologueAfterDialogue = false;
    kuroshioSharkSurgeTimerSec = 0;
    kuroshioPendingAct3ModalAfterReveal = false;
    islandArea?.setTreasureSparkleTarget(null);
    soundManager.stopIslandAmbientAudio();
    soundManager.stopWatercraftAudio();
  };

  const applyActiveAreaVisibility = (targetArea: WorldAreaId): void => {
    activeWorldArea = targetArea;
    clearKuroshioToast(false);
    if (streetLifeSystem.isSittingOnBench()) {
      streetLifeSystem.exitBench();
    }
    streetLifeSystem.clearPrompt();
    if (targetArea !== 'island') {
      resetIslandPlayTransient();
    } else {
      exitIslandBinocularsInternal(false);
    }
    if (npcDialogueSession.isActive()) {
      npcDialogueSession.close();
      takeshibaArea?.endNpcDialogue(null);
      islandArea?.endNpcDialogue(null);
    }
    if (activeWorldLinkNpcId !== null) {
      activeWorldLinkNpcId = null;
      takeshibaArea?.endNpcDialogue(null);
    }
    nearbyTakeshibaNpcScratch.found = false;
    nearbyTakeshibaNpcScratch.npcId = '';
    nearbyTakeshibaNpcScratch.distanceMeters = Infinity;
    nearbyIslandNpcScratch.found = false;
    nearbyIslandNpcScratch.npcId = '';
    nearbyIslandNpcScratch.distanceMeters = Infinity;
    nearbyTalkableCitizenScratch.found = false;
    nearbyTalkableCitizenScratch.npcId = '';
    nearbyTalkableCitizenScratch.distanceMeters = Infinity;
    lastNearbyTalkNpcId = null;

    timeOfDayController?.setAreaAtmosphereProfile(targetArea);
    if (targetArea === 'takeshiba') {
      enforceTakeshibaCityHidden();
      islandArea?.endNpcDialogue(null);
      islandArea?.setActive(false);
      takeshibaArea?.setActive(true);
      takeshibaArea?.setKuroshioCompleted(
        kuroshioMysterySave.stage === 'completed',
      );
      takeshibaArea?.setNightFactor(timeOfDayController?.getNightFactor() ?? 0);
      syncVrConciergeDiverRank(true);
    } else if (targetArea === 'island') {
      enforceTakeshibaCityHidden();
      takeshibaArea?.endNpcDialogue(null);
      takeshibaArea?.setActive(false);
      islandArea?.setActive(true);
      islandArea?.setDiscoveredTreasureIds(islandTreasureState.discoveredIds);
      syncKuroshioVisualsState();
      islandArea?.setNightFactor(timeOfDayController?.getNightFactor() ?? 0);
    } else {
      baysideCruiseSystem.resetTransientState(false);
      soundManager.updateBayCruiseAudio(0, false);
      soundManager.stopIslandAmbientAudio();
      soundManager.stopWatercraftAudio();
      takeshibaArea?.endNpcDialogue(null);
      takeshibaArea?.setActive(false);
      islandArea?.endNpcDialogue(null);
      islandArea?.setActive(false);
      for (let i = 0; i < hiddenCityObjects.length; i += 1) {
        const obj = hiddenCityObjects[i];
        const prev = savedCityObjectVisibility.get(obj);
        if (prev !== undefined) {
          obj.visible = prev;
          savedCityObjectVisibility.delete(obj);
        }
      }
      hiddenCityObjects.length = 0;
    }
    crowdNpcManager?.setArea(targetArea, getCrowdGroundHeight);
    buddyManager?.notifyAreaChange(targetArea);
  };

  const performTrainAreaSwitch = (
    targetArea: WorldAreaId,
    teleportToStation = true,
    triggerStationArrivalTrain = false,
  ): void => {
    applyActiveAreaVisibility(targetArea);
    tpsCamera.setIndoorConstraint(false);
    // エリア切替時に都市固有の進行中環境音を即時ミュート
    if (targetArea === 'takeshiba') {
      soundManager.updateFountainAudio(999);
      soundManager.updateHomeWaterAudio(0, 0);
      soundManager.updatePoliceSiren(0.016, false, 999, 0, 0, 0);
      playerHeadlightSpot.intensity = 0;
    }
    if (triggerStationArrivalTrain) {
      if (targetArea === 'takeshiba') {
        takeshibaArea?.triggerArrivalStop();
      } else {
        cityTrainStation.triggerArrivalStop();
      }
    }
    if (teleportToStation && playerController) {
      const spawnPose =
        targetArea === 'takeshiba' && takeshibaArea
          ? takeshibaArea.getArrivalSpawnPose()
          : cityTrainStation.arrivalSpawnPose;
      playerController.teleportTo(
        spawnPose.x,
        spawnPose.y,
        spawnPose.z,
        spawnPose.yaw,
      );
      playerController.setVisible(true);
      playerController.getPosition(playerPos);
      focusPos.copy(playerPos);
      tpsCamera.snapToTarget(playerPos, spawnPose.yaw, spawnPose.y);
    }
    // FIX-STATION-LIGHTING: エリア移動完了時にライティング・露出・PMREM環境マップを必ず再適用
    syncLightingAndTone();
    inputManager.clearAllInputs();
    emitStatus();
  };

  const stationUpdateCallbacks: TrainStationUpdateCallbacks = {
    onGatePass: () => {
      soundManager.playTicketGatePass();
    },
    onGateBlocked: () => {
      soundManager.playTicketGateReject();
      trainTransitSystem.showToast(
        '🎫 きっぷを かってね！',
        'すぐよこの ① きっぷうりば で かえるよ',
        'warn',
        2800,
      );
    },
    onTrainApproaching: () => {
      trainTransitSystem.showToast(
        '🚃 でんしゃが まもなく つきます！',
        'ホームで すこし まってね',
        'info',
        2600,
      );
    },
    onTrainArrived: () => {
      soundManager.playTrainApproachChime();
    },
  };

  const trainTransitCallbacks = {
    onEnterCabinView: (targetArea: WorldAreaId) => {
      playerController?.setVisible(false);
      trainCabinView.beginRide(
        targetArea === 'takeshiba' ? 'to_takeshiba' : 'to_city',
        timeOfDayController?.getMode() ?? 'day',
        camera.aspect,
      );
      soundManager.updateFountainAudio(999);
      soundManager.updateHomeWaterAudio(0, 0);
      soundManager.updateFootsteps(0, false, 0, false);
    },
    onExitCabinView: () => {
      trainCabinView.endRide();
      soundManager.updateTrainCabinAudio(0, false);
      // FIX-STATION-LIGHTING: 電車車内ビュー終了・降車時にメインシーンのライティング・露出・環境マップを再同期
      syncLightingAndTone();
    },
    onPerformAreaSwitch: (target: WorldAreaId) => {
      performTrainAreaSwitch(target, true, true);
    },
    onPlayArrivalChime: () => {
      soundManager.playTrainArrival();
    },
  };

  const resetTrainStationsAndCabin = (): void => {
    trainCabinView.endRide();
    soundManager.updateTrainCabinAudio(0, false);
    soundManager.updateBayCruiseAudio(0, false);
    baysideCruiseSystem.resetTransientState(false);
    cityTrainStation.resetStationState();
    takeshibaArea?.resetStationState();
    takeshibaArea?.resetCruiseBoatsToDock();
    islandArea?.setActive(false);
    playerController?.setVisible(true);
    syncLightingAndTone();
  };

  const finishIslandVoyage = (
    targetArea: 'island' | 'takeshiba',
    playArrivalSound: boolean,
  ): void => {
    baysideCruiseSystem.finishCruise(false);
    applyActiveAreaVisibility(targetArea);
    trainTransitSystem.setActiveArea(targetArea);
    if (targetArea === 'island') {
      baysideCruiseSystem.markIslandVisited();
      takeshibaArea?.resetCruiseBoatsToDock();
      if (playerController) {
        playerController.teleportTo(
          ISLAND_ARRIVAL_SPAWN_POSE.x,
          ISLAND_ARRIVAL_SPAWN_POSE.y,
          ISLAND_ARRIVAL_SPAWN_POSE.z,
          ISLAND_ARRIVAL_SPAWN_POSE.yaw,
        );
        playerController.setVisible(true);
        playerController.getPosition(playerPos);
        focusPos.copy(playerPos);
        tpsCamera.snapToTarget(
          playerPos,
          ISLAND_ARRIVAL_SPAWN_POSE.yaw,
          ISLAND_ARRIVAL_SPAWN_POSE.y,
        );
      }
      baysideCruiseSystem.showToast(
        '🏝️ しおかぜじま に とうちゃく！',
        'あんないじょ で たけしば ゆき の きっぷ が かえるよ',
        'success',
        4200,
      );
    } else {
      takeshibaArea?.resetCruiseBoatsToDock();
      if (playerController) {
        playerController.teleportTo(
          TAKESHIBA_CRUISE_BOARDING_SPEC.disembarkX,
          TAKESHIBA_CRUISE_BOARDING_SPEC.disembarkY,
          TAKESHIBA_CRUISE_BOARDING_SPEC.disembarkZ,
          TAKESHIBA_CRUISE_BOARDING_SPEC.disembarkYaw,
        );
        playerController.setVisible(true);
        playerController.getPosition(playerPos);
        focusPos.copy(playerPos);
        tpsCamera.snapToTarget(
          playerPos,
          TAKESHIBA_CRUISE_BOARDING_SPEC.disembarkYaw,
          TAKESHIBA_CRUISE_BOARDING_SPEC.disembarkY,
        );
      }
      baysideCruiseSystem.showToast(
        '🌊 たけしば みなと に もどったよ！',
        'また いつでも しおかぜじま へ いけるよ',
        'success',
        3800,
      );
    }
    homeGarageSystem.saveProgressionImmediate(
      timeOfDayController?.getMode() ?? 'day',
      weatherController?.getMode() ?? 'sunny',
      coinSystem.getStatus().totalCollected,
    );
    refreshTitleSaveSummary();
    syncLightingAndTone();
    soundManager.updateBayCruiseAudio(
      0,
      false,
      true,
      0,
      timeOfDayController?.getNightFactor() ?? 0,
    );
    if (playArrivalSound) {
      soundManager.playShipHorn(true);
      soundManager.playCruiseArrivalBell();
    }
    inputManager.clearAllInputs();
    emitStatus();
  };

  const finishBaysideCruiseAndDisembark = (
    playArrivalSound: boolean,
    completedNaturally = false,
  ): void => {
    const finishRes = baysideCruiseSystem.finishCruise(
      playArrivalSound,
      walletSystem,
      completedNaturally,
    );
    soundManager.updateBayCruiseAudio(
      0,
      false,
      activeWorldArea === 'takeshiba',
      0,
      timeOfDayController?.getNightFactor() ?? 0,
    );
    takeshibaArea?.resetCruiseBoatsToDock();
    if (playerController) {
      playerController.teleportTo(
        TAKESHIBA_CRUISE_BOARDING_SPEC.disembarkX,
        TAKESHIBA_CRUISE_BOARDING_SPEC.disembarkY,
        TAKESHIBA_CRUISE_BOARDING_SPEC.disembarkZ,
        TAKESHIBA_CRUISE_BOARDING_SPEC.disembarkYaw,
      );
      playerController.setVisible(true);
      playerController.getPosition(playerPos);
      focusPos.copy(playerPos);
      tpsCamera.snapToTarget(
        playerPos,
        TAKESHIBA_CRUISE_BOARDING_SPEC.disembarkYaw,
        TAKESHIBA_CRUISE_BOARDING_SPEC.disembarkY,
      );
    }
    if (finishRes.finished) {
      homeGarageSystem.saveProgressionImmediate(
        timeOfDayController?.getMode() ?? 'day',
        weatherController?.getMode() ?? 'sunny',
        coinSystem.getStatus().totalCollected,
      );
      refreshTitleSaveSummary();
    }
    // PHASE 6-BAYSIDE2 / 6-BAYSIDE-OCEAN1: 下船時に現在時間帯・天候のライティング＆露出を必ず再同期
    syncLightingAndTone();
    if (playArrivalSound) {
      soundManager.playShipHorn(true);
      soundManager.playCruiseArrivalBell();
    }
    inputManager.clearAllInputs();
    emitStatus();
  };

  const executeCruiseInteractAction = (): boolean => {
    if (
      appScreenMode !== 'playing' ||
      (activeWorldArea !== 'takeshiba' && activeWorldArea !== 'island') ||
      controlMode !== 'foot' ||
      !playerController ||
      arrestCinematic?.isActive() ||
      trainTransitSystem.isInTransit() ||
      trainTransitSystem.isTicketModalOpen() ||
      baysideCruiseSystem.isCruiseActive() ||
      baysideCruiseSystem.isTicketModalOpen() ||
      homeGarageSystem.isModalOpen() ||
      homeGarageSystem.isRestFadeActive() ||
      homeGarageSystem.isSittingOnHomeSeat() ||
      homeGarageSystem.isShowerActive() ||
      missionLoopSystem.isModalOpen() ||
      bankSystem.isModalOpen() ||
      konbiniShopSystem.isModalOpen() ||
      fullMapOpen ||
      npcDialogueSession.isActive() ||
      playgroundPlaySystem.isPlaying() ||
      streetLifeSystem.isSittingOnBench()
    ) {
      return false;
    }
    const kind = baysideCruiseSystem.getNearbyKind();
    if (kind === 'ticket_booth') {
      if (baysideCruiseSystem.openTicketModal()) {
        inputManager.clearAllInputs();
        soundManager.playAtmBeep('tap');
        return true;
      }
      return false;
    }
    if (kind === 'island_ticket_desk') {
      if (baysideCruiseSystem.openIslandTicketModal()) {
        inputManager.clearAllInputs();
        soundManager.playAtmBeep('tap');
        return true;
      }
      return false;
    }
    if (kind === 'island_boarding') {
      const res = baysideCruiseSystem.beginIslandReturnVoyage();
      if (res.started) {
        resetIslandPlayTransient();
        inputManager.clearAllInputs();
        playerController.setVisible(false);
        soundManager.updateFootsteps(0, false, 0, false);
        soundManager.playShipHorn(false);
        islandArea?.updateArea(0, 'to_takeshiba', 0);
        if (
          islandArea?.computeVoyageCamera(
            baysideCruiseSystem.getCameraMode(),
            baysideCruiseSystem.getLookYawOffset(),
            baysideCruiseSystem.getLookPitchOffset(),
            baysideCruiseSystem.getOverviewDistance(),
            cruiseCamPosScratch,
            cruiseCamLookScratch,
          )
        ) {
          camera.position.copy(cruiseCamPosScratch);
          camera.lookAt(cruiseCamLookScratch);
        }
        homeGarageSystem.saveProgressionImmediate(
          timeOfDayController?.getMode() ?? 'day',
          weatherController?.getMode() ?? 'sunny',
          coinSystem.getStatus().totalCollected,
        );
      } else if (res.reason === 'no_ticket') {
        soundManager.playTicketGateReject();
      }
      return true;
    }
    if (kind === 'ship_boarding') {
      const res = baysideCruiseSystem.beginCruise();
      if (res.started) {
        inputManager.clearAllInputs();
        playerController.setVisible(false);
        soundManager.updateFootsteps(0, false, 0, false);
        if (res.voyageDirection === 'to_island') {
          void islandArea?.ensureLoaded();
          applyActiveAreaVisibility('island');
          trainTransitSystem.setActiveArea('island');
          syncLightingAndTone();
          soundManager.playShipHorn(false);
          islandArea?.updateArea(0, 'to_island', 0);
          if (
            islandArea?.computeVoyageCamera(
              baysideCruiseSystem.getCameraMode(),
              baysideCruiseSystem.getLookYawOffset(),
              baysideCruiseSystem.getLookPitchOffset(),
              baysideCruiseSystem.getOverviewDistance(),
              cruiseCamPosScratch,
              cruiseCamLookScratch,
            )
          ) {
            camera.position.copy(cruiseCamPosScratch);
            camera.lookAt(cruiseCamLookScratch);
          }
          homeGarageSystem.saveProgressionImmediate(
            timeOfDayController?.getMode() ?? 'day',
            weatherController?.getMode() ?? 'sunny',
            coinSystem.getStatus().totalCollected,
          );
          return true;
        }
        // PHASE 6-BAYSIDE-OCEAN1: 「やけい＆はなび クルーズ」は昼/夕方でも出航時に自動で夜へ切替＆完全同期
        if (
          res.shouldSwitchToNight &&
          timeOfDayController &&
          timeOfDayController.getMode() !== 'night'
        ) {
          timeOfDayController.setModeImmediate(
            'night',
            weatherController?.getLightingModifier() ?? null,
          );
          syncLightingAndTone();
        }
        soundManager.playShipHorn(false);
        takeshibaArea?.updateArea(
          0,
          true,
          0,
          undefined,
          undefined,
          baysideCruiseSystem.getActiveCourseId(),
          cruiseEventAudioHooks,
        );
        if (
          takeshibaArea?.computeCruiseCamera(
            baysideCruiseSystem.getCameraMode(),
            baysideCruiseSystem.getLookYawOffset(),
            baysideCruiseSystem.getLookPitchOffset(),
            baysideCruiseSystem.getOverviewDistance(),
            cruiseCamPosScratch,
            cruiseCamLookScratch,
          )
        ) {
          camera.position.copy(cruiseCamPosScratch);
          camera.lookAt(cruiseCamLookScratch);
        }
        homeGarageSystem.saveProgressionImmediate(
          timeOfDayController?.getMode() ?? 'day',
          weatherController?.getMode() ?? 'sunny',
          coinSystem.getStatus().totalCollected,
        );
      } else if (res.reason === 'no_ticket') {
        soundManager.playTicketGateReject();
      }
      return true;
    }
    return false;
  };

  const executeTrainInteractAction = (): boolean => {
    if (
      appScreenMode !== 'playing' ||
      controlMode !== 'foot' ||
      !playerController ||
      arrestCinematic?.isActive() ||
      trainTransitSystem.isInTransit() ||
      baysideCruiseSystem.isCruiseActive() ||
      baysideCruiseSystem.isTicketModalOpen() ||
      homeGarageSystem.isModalOpen() ||
      homeGarageSystem.isRestFadeActive() ||
      homeGarageSystem.isSittingOnHomeSeat() ||
      homeGarageSystem.isShowerActive() ||
      missionLoopSystem.isModalOpen() ||
      bankSystem.isModalOpen() ||
      konbiniShopSystem.isModalOpen() ||
      fullMapOpen ||
      npcDialogueSession.isActive() ||
      playgroundPlaySystem.isPlaying() ||
      streetLifeSystem.isSittingOnBench()
    ) {
      return false;
    }
    const kind = trainTransitSystem.getNearbyKind();
    if (kind === 'ticket_machine') {
      if (trainTransitSystem.openTicketModal()) {
        inputManager.clearAllInputs();
        soundManager.playAtmBeep('tap');
        return true;
      }
      return false;
    }
    if (kind === 'ticket_gate') {
      const hasTicket =
        trainTransitSystem.getCurrentDirectionTicketCount() > 0;
      const result =
        activeWorldArea === 'takeshiba' && takeshibaArea
          ? takeshibaArea.tryOpenGateManually(hasTicket, false)
          : cityTrainStation.tryOpenGateManually(hasTicket, false);
      if (result === 'opened') {
        soundManager.playTicketGatePass();
      } else {
        soundManager.playTicketGateReject();
        trainTransitSystem.showToast(
          '🎫 きっぷを かってね！',
          'すぐよこの ① きっぷうりば で かえるよ',
          'warn',
          2800,
        );
      }
      return true;
    }
    if (kind === 'train_boarding') {
      if ((policeSystem?.getWantedLevel() ?? 0) > 0) {
        trainTransitSystem.showToast(
          '🚨 手配中は電車に乗車できません',
          '警察の追跡を振り切ってから駅へお越しください',
          'warn',
          3200,
        );
        return true;
      }
      if (timeAttackSystem.isRunning() || missionLoopSystem.isActive()) {
        trainTransitSystem.showToast(
          '進行中のミッション・タイムアタックを完了または中断してから乗車してください',
          null,
          'warn',
          3200,
        );
        return true;
      }
      const isGoingToTakeshiba = trainTransitSystem.getActiveArea() === 'city';
      const currentStationTrainState =
        activeWorldArea === 'takeshiba' && takeshibaArea
          ? takeshibaArea.getTrainState()
          : cityTrainStation.getTrainState();
      const res = trainTransitSystem.beginBoardingTransit(
        currentStationTrainState,
        isGoingToTakeshiba && takeshibaArea
          ? () => takeshibaArea!.ensureLoaded()
          : undefined,
      );
      if (res.started) {
        inputManager.clearAllInputs();
        playerController.setVisible(false);
        soundManager.updateFootsteps(0, false, 0, false);
        soundManager.playTrainDoorClose();
        soundManager.playTrainDeparture();
        if (activeWorldArea === 'takeshiba' && takeshibaArea) {
          takeshibaArea.startTrainDeparture();
        } else {
          cityTrainStation.startTrainDeparture();
        }
        homeGarageSystem.saveProgressionImmediate(
          timeOfDayController?.getMode() ?? 'day',
          weatherController?.getMode() ?? 'sunny',
          coinSystem.getStatus().totalCollected,
        );
      } else if (res.reason === 'no_ticket') {
        soundManager.playTicketGateReject();
      } else {
        soundManager.playAtmBeep('tap');
      }
      return true;
    }
    return false;
  };

  // 2-A / 2-B / 2-C / 5-HOME1: 運転可能な全車両をロード＆保存済みガレージ展示/格納状態を重複ゼロで復元
  for (const vehicleConfig of DRIVABLE_VEHICLES) {
    const initDisp = homeGarageSystem.getInitialVehicleDisposition(vehicleConfig.id);
    if (initDisp === 'garage_active') {
      const bay = PLAYER_HOME_METRICS.garageBayPose;
      collisionWorld.upsertCollider(
        vehicleConfig.id,
        bay.x,
        bay.z,
        vehicleConfig.placeholderDimensions.width * vehicleConfig.colliderShrink,
        vehicleConfig.placeholderDimensions.length * vehicleConfig.colliderShrink,
        bay.yaw,
        bay.y,
        bay.y + vehicleConfig.placeholderDimensions.height,
      );
    } else if (initDisp === 'street') {
      collisionWorld.upsertCollider(
        vehicleConfig.id,
        vehicleConfig.initialPosition.x,
        vehicleConfig.initialPosition.z,
        vehicleConfig.placeholderDimensions.width * vehicleConfig.colliderShrink,
        vehicleConfig.placeholderDimensions.length * vehicleConfig.colliderShrink,
        vehicleConfig.initialRotationY,
        0,
        vehicleConfig.placeholderDimensions.height,
      );
    }

    loadHeroVehicle(maxAnisotropy, vehicleConfig)
      .then((vehicle) => {
        if (isDisposed) {
          vehicle.dispose();
          return;
        }
        loadedVehicles.push(vehicle);
        scene.add(vehicle.root);
        // 5-B: 運転可能車両は雨濡れ質感と損傷（傷・煤・黒焦げ）を VehicleDamageVisualController で競合なく合成制御
        const vc = new VehicleController(vehicle, collisionWorld);
        vc.setLightsIntensity(timeOfDayController?.getHeadlightFactor() ?? 0);
        vc.setPropImpactHandler((inp, out) =>
          propImpactSystem.tryTriggerVehicleImpact(inp, out),
        );
        // 5-HOME1: マイガレージ保管車両の復元（展示1台はガレージベイへ、他スロットは非表示格納で重複増殖ゼロ）
        homeGarageSystem.applySavedGarageStateOnVehicleLoad(
          vc,
          weatherController?.getRainAmount() ?? 0,
        );
        // 5-LOOP1: 選択中の愛車カスタムペイントを対応個人車両（非バス）へ自動適用
        if (!isBusVehicle(vc) && vc.hasPaintableBody()) {
          const paintSpec = getCustomPaintSpec(
            missionLoopSystem.getSelectedPaintId(),
          );
          if (paintSpec !== null) {
            vc.setCustomPaint(paintSpec, weatherController?.getRainAmount() ?? 0);
          }
        }
        vehicleControllers.push(vc);
        drivableObstaclesPool.push({
          id: vehicleConfig.id,
          kind: 'drivable',
          x: vehicle.root.position.x,
          z: vehicle.root.position.z,
          yaw: vehicle.root.rotation.y,
          halfW: vehicle.dimensions.width * 0.5,
          halfD: vehicle.dimensions.length * 0.5,
        });
        emitStatus();
      })
      .catch((err: unknown) => {
        if (isDisposed) return;
        collisionWorld.removeCollider(vehicleConfig.id);
        heroVehicleError =
          err instanceof Error
            ? `${vehicleConfig.displayName}: ${err.message}`
            : `Failed to load ${vehicleConfig.displayName}`;
        emitStatus();
      });
  }

  // 3-A / 3-B: AI 交通車両4台（左側通行・バンパー基準車間維持・信号停止・OBB分離）
  const trafficManager = new TrafficManager(
    scene,
    collisionWorld,
    maxAnisotropy,
    (nextTrafficStatus) => {
      trafficStatus = nextTrafficStatus;
      emitStatus();
    },
    TRAFFIC_VEHICLE_CONFIGS,
    (vehicleRoot) => {
      weatherController?.registerVehicleObject(vehicleRoot);
    },
  );

  // 3-B: 重要会話NPC（田中・佐藤）・SWAT警察・店舗/竹芝/島NPC共有テンプレート管理（旧環境モブ20体は PHASE 6-NPC1 CrowdNpcManager へ置換）
  const pedestrianManager = new PedestrianManager(
    scene,
    collisionWorld,
    maxAnisotropy,
    (nextPedStatus) => {
      pedestrianStatus = nextPedStatus;
      emitStatus();
    },
    undefined,
    false,
  );
  // PHASE 6-NPC1: リアル頭身NPC9体＋共通モーション8本・60FPS群衆LODマネージャー
  crowdNpcManager = new CrowdNpcManager(scene, maxAnisotropy);
  crowdNpcManager.setArea(activeWorldArea, getCrowdGroundHeight);
  // PHASE 6-BUDDY1: 近未来AI相棒ドローン「カッチョ」初期化＆セーブ自動連携
  const persistBuddySaveImmediate = (): void => {
    if (!buddyManager) return;
    homeGarageSystem.saveProgressionImmediate(
      timeOfDayController?.getMode() ?? 'day',
      weatherController?.getMode() ?? 'sunny',
      coinSystem.getStatus().totalCollected,
    );
  };
  buddyManager = new BuddyManager(
    scene,
    soundManager,
    homeGarageSystem.getInitialSavedBuddyKaccho(),
    persistBuddySaveImmediate,
  );
  homeGarageSystem.setBuddyKacchoProvider(() =>
    buddyManager
      ? buddyManager.getSaveRecord()
      : { enabled: true, bondPoints: 0, bondLevel: 1, petCount: 0 },
  );

  // PHASE 7-ZF1: 元の街・さくら中央駅前 ZERO FRONTIER サイバー告知ボード（歩道非干渉・コライダー登録済）
  cityVrPromoBoard = createCityVrPromoBoard(scene, collisionWorld, maxAnisotropy);
  cityVrPromoBoard.setNightFactor(timeOfDayController.getNightFactor());

  // PHASE 7-ZF1: 独立VR空間（白×シアン クリーンSF試験室）＆完全分離セッション管理
  vrStageEnv = createVrStageEnvironment(scene, renderer, maxAnisotropy);
  const vrHiddenSceneSnapshot: Array<{ obj: THREE.Object3D; prevVisible: boolean }> = [];
  let vrSavedBackground: THREE.Color | THREE.Texture | THREE.CubeTexture | null = null;
  let vrSavedFog: THREE.Fog | THREE.FogExp2 | null = null;
  let vrSavedEnvironment: THREE.Texture | null = null;
  let vrSavedEnvironmentIntensity = scene.environmentIntensity;
  let vrSavedExposure = renderer.toneMappingExposure;
  const vrBgColor = new THREE.Color(VR_STAGE_CONFIG.backgroundColorHex);
  const vrFogInstance = new THREE.FogExp2(
    VR_STAGE_CONFIG.fogColorHex,
    VR_STAGE_CONFIG.fogDensity,
  );
  let vrBossReactorActive = false;
  let vrActiveStageId: VrStageId = 'chapter1_lab';

  applyVrStageLightingImmediate = (options?: { rebuildEnv?: boolean }): void => {
    if (!vrStageEnv) return;
    // 街ライト・車両スポットを確実に遮断し、選択ステージ専用の照明・環境・露出を補間ゼロで即時確定
    dirLight.visible = false;
    hemiLight.visible = false;
    playerHeadlightSpot.intensity = 0;
    const isCyberTakeshiba = vrActiveStageId === 'sector02_cyber_takeshiba';
    vrStageEnv.setStageEnvironment(vrActiveStageId);
    vrStageEnv.setBossReactorMode(!isCyberTakeshiba && vrBossReactorActive);
    vrStageEnv.setActive(true);
    if (isCyberTakeshiba) {
      vrBgColor.setHex(VR_CYBER_TAKESHIBA_THEME.backgroundColorHex);
      vrFogInstance.color.setHex(VR_CYBER_TAKESHIBA_THEME.fogColorHex);
      vrFogInstance.density = VR_CYBER_TAKESHIBA_THEME.fogDensity;
    } else if (vrBossReactorActive) {
      vrBgColor.setHex(0x220807);
      vrFogInstance.color.setHex(0x360d0a);
      vrFogInstance.density = 0.0068;
    } else {
      vrBgColor.setHex(VR_STAGE_CONFIG.backgroundColorHex);
      vrFogInstance.color.setHex(VR_STAGE_CONFIG.fogColorHex);
      vrFogInstance.density = VR_STAGE_CONFIG.fogDensity;
    }
    scene.background = vrBgColor;
    scene.fog = vrFogInstance;
    const vrEnvTex = vrStageEnv.ensureEnvironmentReady(Boolean(options?.rebuildEnv));
    if (vrEnvTex) {
      scene.environment = vrEnvTex;
    } else {
      cityEnv.ensureEnvironmentAttached();
    }
    scene.environmentIntensity = isCyberTakeshiba
      ? VR_CYBER_TAKESHIBA_THEME.environmentIntensity
      : vrBossReactorActive
        ? 0.92
        : 1.15;
    rendererBundle.syncColorManagement(
      isCyberTakeshiba
        ? VR_CYBER_TAKESHIBA_THEME.toneMappingExposure
        : vrBossReactorActive
          ? 1.12
          : 1.16,
    );
    vrStageEnv.root.updateMatrixWorld(true);
  };

  const persistZeroFrontierSaveImmediate = (): void => {
    if (!vrSessionManager) return;
    homeGarageSystem.saveProgressionImmediate(
      timeOfDayController?.getMode() ?? 'day',
      weatherController?.getMode() ?? 'sunny',
      coinSystem.getStatus().totalCollected,
    );
  };

  const captureVrCitySnapshot = (): VrCityReturnSnapshot => {
    if (playerController) {
      playerController.getPosition(playerPos);
    }
    return {
      area: activeWorldArea,
      playerX: playerPos.x,
      playerY: playerPos.y,
      playerZ: playerPos.z,
      playerYaw: playerController?.getYaw() ?? 0,
      controlMode,
      vehicleId: activeVehicle?.getId() ?? null,
      timeOfDay: timeOfDayController?.getMode() ?? 'day',
      weather: weatherController?.getMode() ?? 'sunny',
      walletBalanceAtEntryRef: walletSystem.getStatus().balance,
    };
  };

  const enterVrWorldVisuals = (stageId: VrStageId): void => {
    if (!vrStageEnv) {
      throw new Error('VR stage environment is not initialized');
    }
    // 既存の会話・ベンチ・街UI・羅針盤トーストを一掃
    clearKuroshioToast(false);
    closeNpcDialogueInternal(false);
    if (activeWorldLinkNpcId !== null) {
      activeWorldLinkNpcId = null;
      takeshibaArea?.endNpcDialogue(null);
    }
    if (streetLifeSystem.isSittingOnBench()) {
      standUpFromBench();
    }
    playerHeadlightSpot.intensity = 0;

    if (!vrVisualsIsolated) {
      vrHiddenSceneSnapshot.length = 0;
      const children = scene.children;
      for (let i = 0; i < children.length; i += 1) {
        const child = children[i];
        if (
          child === vrStageEnv.root ||
          (loadedPlayer !== null && child === loadedPlayer.root) ||
          (buddyManager !== null && child === buddyManager.root)
        ) {
          continue;
        }
        vrHiddenSceneSnapshot.push({ obj: child, prevVisible: child.visible });
        child.visible = false;
      }
      vrSavedBackground = scene.background;
      vrSavedFog = scene.fog;
      vrSavedEnvironment = scene.environment;
      vrSavedEnvironmentIntensity = scene.environmentIntensity;
      vrSavedExposure = renderer.toneMappingExposure;
      vrVisualsIsolated = true;
    }

    vrActiveStageId = stageId;
    vrBossReactorActive = stageId === 'chapter1_boss_atlas';
    vrCamSafeDistBlend = -1;
    vrStageEnv.setStageEnvironment(stageId);
    vrStageEnv.resetStageRun();
    applyVrStageLightingImmediate?.();
    soundManager.setVrAudioSuspended(true);
    resetGameplayCameraFovAndZoom(true);
    resetViewportScrollSafe();
  };

  const restoreCityWorldVisuals = (snapshot: VrCityReturnSnapshot): void => {
    vrActiveStageId = 'chapter1_lab';
    vrBossReactorActive = false;
    vrCamSafeDistBlend = -1;
    vrStageEnv?.setBossReactorMode(false);
    vrStageEnv?.setActive(false);

    if (vrVisualsIsolated) {
      for (let i = 0; i < vrHiddenSceneSnapshot.length; i += 1) {
        const entry = vrHiddenSceneSnapshot[i];
        entry.obj.visible = entry.prevVisible;
      }
      vrHiddenSceneSnapshot.length = 0;
      scene.background = vrSavedBackground;
      scene.fog = vrSavedFog;
      scene.environment = vrSavedEnvironment;
      scene.environmentIntensity = vrSavedEnvironmentIntensity;
      rendererBundle.syncColorManagement(vrSavedExposure);
      vrVisualsIsolated = false;
    }

    soundManager.setVrAudioSuspended(false);

    // VR 退室時に必ず基準 FOV (55°)・基準カメラ距離・ビューポート位置へ強制リセット
    resetGameplayCameraFovAndZoom(true);

    // 受付前安全座標（竹芝エリアからのダイブ時は必ず受付前、それ以外は元座標）へ復元
    // ※財布残高は絶対にスナップショットで上書きしない
    const returnToReception = snapshot.area === 'takeshiba';
    const rx = returnToReception
      ? VR_ARENA_PLACEMENT.reception.returnSpawnX
      : snapshot.playerX;
    const ry = returnToReception
      ? VR_ARENA_PLACEMENT.reception.returnSpawnY
      : snapshot.playerY;
    const rz = returnToReception
      ? VR_ARENA_PLACEMENT.reception.returnSpawnZ
      : snapshot.playerZ;
    const ryaw = returnToReception
      ? VR_ARENA_PLACEMENT.reception.returnSpawnYaw
      : snapshot.playerYaw;

    if (playerController) {
      playerController.teleportTo(rx, ry, rz, ryaw);
      playerController.setVisible(true);
      playerController.getPosition(playerPos);
      focusPos.copy(playerPos);
      tpsCamera.snapToTarget(playerPos, ryaw, ry);
    }

    syncLightingAndTone();
    inputManager.clearAllInputs();
    resetViewportScrollSafe();
    lastFrameTime = performance.now();
  };

  vrCombatManager = new VrCombatManager({
    stageRoot: vrStageEnv.root,
    getCollisionWorld: () =>
      vrStageEnv ? vrStageEnv.collisionWorld : collisionWorld,
    getCamera: () => camera,
    getPlayerModel: () => loadedPlayer,
    getPlayerPose: () => {
      if (playerController) {
        playerController.getPosition(playerPos);
        vrPlayerPoseScratch.x = playerPos.x;
        vrPlayerPoseScratch.y = playerPos.y;
        vrPlayerPoseScratch.z = playerPos.z;
        vrPlayerPoseScratch.yaw = playerController.getYaw();
      } else {
        vrPlayerPoseScratch.x = playerPos.x;
        vrPlayerPoseScratch.y = playerPos.y;
        vrPlayerPoseScratch.z = playerPos.z;
        vrPlayerPoseScratch.yaw = 0;
      }
      return vrPlayerPoseScratch;
    },
    setPlayerPositionAndYaw: (x, y, z, yaw) => {
      if (playerController) {
        playerController.nudgeHorizontalPose(x, y, z, yaw);
        playerController.getPosition(playerPos);
        focusPos.copy(playerPos);
      } else {
        playerPos.set(x, y, z);
        focusPos.copy(playerPos);
      }
    },
    isNearStageTerminal: (px, pz) =>
      vrStageEnv
        ? vrStageEnv.isPlayerNearTerminal(px, pz)
        : { near: false, distM: Infinity },
    triggerStageTerminalVisual: () => {
      vrStageEnv?.triggerTerminalActivated();
    },
    addCameraShake: (intensity, decayRate) => {
      tpsCamera.addShake(intensity, decayRate);
    },
    setCameraFovOffsetDeg: (offsetDeg) => {
      if (isDisposed || islandBinocularsActive) return;
      const safeOffset =
        vrSessionManager?.isVrActive() && Number.isFinite(offsetDeg)
          ? Math.max(-4, Math.min(12.5, offsetDeg))
          : 0;
      if (Math.abs(safeOffset - vrCombatFovOffsetDeg) <= 1e-3) return;
      vrCombatFovOffsetDeg = safeOffset;
      camera.fov = clampGameplayCameraFov(
        BINOCULAR_DEFAULT_TPS_FOV_DEG + vrCombatFovOffsetDeg,
      );
      camera.updateProjectionMatrix();
    },
    getAudioContext: () => soundManager.getAudioContext(),
    isAudioMuted: () => soundManager.isMuted(),
    getMasterVolume01: () => soundManager.getMasterVolume(),
    onKacchoDirective: (directive) => {
      if (!buddyManager) return;
      if (!directive) {
        buddyManager.setVrCombatReaction(false, false);
        buddyManager.setExternalDirective(null);
        return;
      }
      vrKacchoTargetPosScratch.x = directive.targetPos.x;
      vrKacchoTargetPosScratch.y = directive.targetPos.y;
      vrKacchoTargetPosScratch.z = directive.targetPos.z;
      vrKacchoDirectiveScratch.overrideEmotion = directive.emotion;
      vrKacchoDirectiveScratch.overrideTargetPos = vrKacchoTargetPosScratch;
      vrKacchoDirectiveScratch.suppressChatter = true;
      if (directive.lookAt) {
        vrKacchoLookAtScratch.x = directive.lookAt.x;
        vrKacchoLookAtScratch.y = directive.lookAt.y;
        vrKacchoLookAtScratch.z = directive.lookAt.z;
        vrKacchoDirectiveScratch.lookAtTarget = vrKacchoLookAtScratch;
      } else {
        vrKacchoDirectiveScratch.lookAtTarget = null;
      }
      buddyManager.setExternalDirective(vrKacchoDirectiveScratch);
      buddyManager.setVrCombatReaction(
        Boolean(directive.reversalGlow),
        Boolean(directive.pinchBlink),
      );
      if (directive.spin) {
        buddyManager.triggerVrSupportSpin();
      }
      if (directive.adviceBounce) {
        buddyManager.triggerVrAdviceBounce();
      }
    },
    onCombatFinished: (summary) => {
      resetGameplayCameraFovAndZoom(false);
      resetViewportScrollSafe();
      vrSessionManager?.notifyCombatFinished(summary);
      syncVrConciergeDiverRank();
    },
    syncTutorialVisual: (state) => {
      vrStageEnv?.setTutorialVisualState(state);
    },
    syncBoostPadStates: (states) => {
      vrStageEnv?.syncBoostPadStates(states);
    },
    syncDestructibleStates: (states) => {
      vrStageEnv?.syncDestructibleStates(states);
    },
    spawnDestructionDebris: (x, y, z, count, accentHex) => {
      vrStageEnv?.spawnDestructionDebris(x, y, z, count, accentHex);
    },
    onTutorialCompleted: () => {
      vrSessionManager?.markChapter1TutorialCompleted();
    },
    onSector01IntroSeen: () => {
      vrSessionManager?.markSector01IntroSeen();
    },
    onBossAtlasIntroSeen: () => {
      vrSessionManager?.markBossAtlasIntroSeen();
    },
    onSector02IntroSeen: () => {
      vrSessionManager?.markSector02IntroSeen();
    },
    onHudDirty: () => {
      emitStatusSafe?.();
    },
    maxAnisotropy,
  });

  vrSessionManager = new VrSessionManager(
    {
      captureCitySnapshot: captureVrCitySnapshot,
      enterVrWorldVisuals: (stageId) => {
        enterVrWorldVisuals(stageId);
      },
      restoreCityWorldVisuals,
      clearAllInputs: () => {
        inputManager.clearAllInputs();
        vrCombatManager?.releaseAllCombatInputs();
      },
      teleportPlayerInVr: (x, y, z, yaw) => {
        vrCamSafeDistBlend = -1;
        vrStageEnv?.resetStageRun();
        if (vrVisualsIsolated) {
          applyVrStageLightingImmediate?.();
        }
        resetGameplayCameraFovAndZoom(true);
        resetViewportScrollSafe();
        if (playerController) {
          playerController.teleportTo(x, y, z, yaw);
          playerController.setVisible(true);
          playerController.getPosition(playerPos);
          focusPos.copy(playerPos);
          tpsCamera.snapToTarget(playerPos, yaw, y);
        } else {
          playerPos.set(x, y, z);
          focusPos.copy(playerPos);
        }
        buddyManager?.setVrLinkMode(true, { x, y, z, yaw });
      },
      onVrBuddyLinkChanged: (linked) => {
        if (!linked) {
          buddyManager?.setExternalDirective(null);
          buddyManager?.setVrLinkMode(false);
        }
      },
      onVrCombatStart: (params) =>
        vrCombatManager ? vrCombatManager.startStageCombat(params) : false,
      onVrCombatPauseChanged: (paused) => {
        if (paused) {
          clearKuroshioToast(false);
        } else {
          resetGameplayCameraFovAndZoom(false);
          resetViewportScrollSafe();
        }
        vrCombatManager?.setPaused(paused);
      },
      onVrCombatTerminalActivate: (runId) =>
        vrCombatManager ? vrCombatManager.triggerTerminalActivate(runId) : false,
      onVrCombatAbort: () =>
        vrCombatManager ? vrCombatManager.abortRun() : null,
      onVrCombatStopAndPurge: (phase, accessMode) => {
        vrCombatManager?.stopAndPurgeAll(phase, accessMode);
        if (Math.abs(vrCombatFovOffsetDeg) > 1e-4) {
          resetGameplayCameraFovAndZoom(false);
        }
      },
      onVrUiClickSe: () => {
        vrCombatManager?.playUiClickSe();
      },
      onPreloadLobbySfx: () => {
        vrCombatManager?.preloadLobbySfx();
      },
      onPlayLobbySe: (event) => {
        vrCombatManager?.playLobbySe(event);
      },
      onStoryBgmStart: () => {
        vrCombatManager?.startStoryTheaterBgm();
      },
      onStoryBgmStop: (immediate) => {
        vrCombatManager?.stopStoryTheaterBgm(immediate);
      },
      getCityWalletBalanceYen: () => walletSystem.getBalance(),
      spendCityWalletYen: (amount) => walletSystem.spend(amount),
      addCityWalletYen: (amount) => walletSystem.addBonus(amount),
      onSaveDirty: persistZeroFrontierSaveImmediate,
      onStatusChanged: () => {
        syncVrConciergeDiverRank();
        emitStatusSafe?.();
      },
      getAudioContext: () => soundManager.getAudioContext(),
      isAudioMuted: () => soundManager.isMuted(),
    },
    homeGarageSystem.getInitialSavedZeroFrontier(),
  );
  syncVrConciergeDiverRank(true);
  homeGarageSystem.setZeroFrontierProvider(() =>
    vrSessionManager
      ? vrSessionManager.getSaveRecord()
      : createDefaultZeroFrontierSave(),
  );

  // PHASE 7-ZF1 (10-A2/B1): URLクエリからの直接VRステージ侵入試行を安全ガードで確実にブロック
  if (typeof window !== 'undefined' && window.location.search) {
    const directVrGuard = vrSessionManager.checkDirectUrlGuard(
      window.location.search,
    );
    if (directVrGuard.attemptedVrBypass && !directVrGuard.allowed) {
      pendingUrlWarpTarget = null;
    }
  }
  impactPedestrianManager = pedestrianManager;
  // PHASE 5-KONBINI2: 既存リアル NPC モデル（claire）を北通りコンビニ店内レジ店員として共有再利用
  pedestrianManager.onCitizenTemplateReady(
    KONBINI_NORTH_CLERK_SPEC.preferredModelId,
    (clerkTemplate) => {
      japaneseLandmarks.attachKonbiniNorthClerkTemplate(clerkTemplate);
    },
  );
  // PHASE 6-BAYSIDE1: 既存ロード済み Mixamo 市民モデルを竹芝エリア観光客 NPC へ共有再利用（追加GLB/テクスチャ0）
  for (const baysideModelId of [
    'claire',
    'ch09',
    'ch29',
    'ch01',
    'talking_phone',
    'ch42',
  ]) {
    pedestrianManager.onCitizenTemplateReady(baysideModelId, (tpl) => {
      takeshibaArea?.attachCitizenTemplate(baysideModelId, tpl);
      islandArea?.attachCitizenTemplate(baysideModelId, tpl);
    });
  }

  // 5-F2: 散歩する犬3匹（dog_opt.glb 共有・GPU プロシージャル骨格）＆ 空の鳥16羽＋公園/駅前ハト12羽（各1DC）
  dogSystem = new DogSystem(scene, collisionWorld, maxAnisotropy);
  wildlifeSystem = new WildlifeSystem(scene, collisionWorld);
  impactWildlifeSystem = wildlifeSystem;

  /** 5-F2 / 6-BAYSIDE-LIFE1: ベンチ・テラス席から立ち上がり、安全な歩道位置へ復帰 */
  const standUpFromBench = (): void => {
    const seat = streetLifeSystem.exitBench();
    if (!seat || !playerController) return;
    const gy = Math.max(
      0,
      getActiveCollisionWorld().getGroundHeight(seat.standX, seat.standZ),
    );
    playerController.teleportTo(seat.standX, gy, seat.standZ, seat.facingYaw);
    playerController.getPosition(playerPos);
    focusPos.copy(playerPos);
  };

  /** HOME-05: 自宅 1F ソファ・2F 書斎チェアへ着座（FIX-BENCH-HEAD 安全角クランプ共通利用） */
  const sitOnHomeSeat = (seatId: HomeSeatId): boolean => {
    if (
      controlMode !== 'foot' ||
      !playerController ||
      !playerController.getIsGrounded() ||
      streetLifeSystem.isSittingOnBench() ||
      playgroundPlaySystem.isPlaying() ||
      homeGarageSystem.isShowerActive() ||
      homeGarageSystem.isSittingOnHomeSeat()
    ) {
      return false;
    }
    const pose = playerHome.getSeatWorldPose(seatId);
    playerController.enterHomeSeat(
      pose.seatRootX,
      pose.seatRootY,
      pose.seatRootZ,
      pose.facingYaw,
    );
    playerController.getPosition(playerPos);
    focusPos.copy(playerPos);
    homeSeatCameraBaseYaw = pose.cameraPreferredYaw;
    homeSeatElapsedSec = 0;
    homeGarageSystem.enterHomeSeat(seatId, pose.label);
    soundManager.playHomeSeat(true);
    soundManager.updateFootsteps(0, false, 0, false);
    return true;
  };

  /** HOME-05: 自宅ソファ・椅子から家具 OBB 外安全座標へ起立 */
  const standUpFromHomeSeat = (): void => {
    const seatId = homeGarageSystem.getActiveHomeSeatId();
    if (!seatId || !playerController) return;
    const pose = playerHome.getSeatWorldPose(seatId);
    playerController.teleportTo(
      pose.standX,
      pose.standY,
      pose.standZ,
      pose.facingYaw,
    );
    playerController.getPosition(playerPos);
    focusPos.copy(playerPos);
    homeGarageSystem.exitHomeSeat();
    tpsCamera.alignBehind(pose.facingYaw);
    soundManager.playHomeSeat(false);
  };

  /** HOME-07B: 2F シャワー入浴演出を開始 */
  const startHomeShower = (): boolean => {
    if (
      controlMode !== 'foot' ||
      !playerController ||
      streetLifeSystem.isSittingOnBench() ||
      playgroundPlaySystem.isPlaying() ||
      homeGarageSystem.isSittingOnHomeSeat()
    ) {
      return false;
    }
    const wanted = policeSystem?.getWantedLevel() ?? 0;
    if (!homeGarageSystem.startShowerSequence(wanted)) {
      return wanted > 0;
    }
    const pose = playerHome.getShowerWorldPose();
    playerController.teleportTo(pose.x, pose.y, pose.z, pose.yaw);
    playerController.getPosition(playerPos);
    focusPos.copy(playerPos);
    homeShowerCameraBaseYaw = pose.cameraPreferredYaw;
    homeShowerElapsedSec = 0;
    playerHome.setShowerSequenceState(true, 0.15);
    inputManager.clearAllInputs();
    soundManager.updateFootsteps(0, false, 0, false);
    soundManager.playHomeShowerStart();
    return true;
  };

  /** HOME-07B: 入浴演出の中断クリーンアップ */
  const cancelHomeShower = (): void => {
    homeGarageSystem.cancelShowerSequence();
    playerHome.setShowerSequenceState(false, 0);
  };

  /** 5-HOME1 / 5-HOME3 / HOME-05 / 07B / 12: E/F キー・タッチボタン共通の自宅プロンプト実行 */
  const executeHomePromptAction = (): boolean => {
    const prompt = homeGarageSystem.getPromptKind();
    if (prompt === 'home_seat_stand') {
      standUpFromHomeSeat();
      return true;
    }
    if (prompt === 'home_seat') {
      const seatId = homeGarageSystem.getNearbySeatId();
      return seatId ? sitOnHomeSeat(seatId) : false;
    }
    if (prompt === 'home_shower') {
      return startHomeShower();
    }
    if (prompt === 'home_closet') {
      const wanted = policeSystem?.getWantedLevel() ?? 0;
      if (homeGarageSystem.openClosetModal(wanted)) {
        playerHome.setClosetModalOpen(true);
        inputManager.clearAllInputs();
        soundManager.updateFootsteps(0, false, 0, false);
        return true;
      }
      return wanted > 0;
    }
    if (prompt === 'home_tv') {
      return openKuroshioTvNewsInternal();
    }
    if (prompt === 'home_kuroshio_display') {
      return openHomeKuroshioDisplayModalInternal();
    }
    if (getHomeGimmickFromPrompt(prompt) !== 'none') {
      return triggerActiveHomeGimmick();
    }
    if (
      homeGarageSystem.triggerPromptAction(
        policeSystem?.getWantedLevel() ?? 0,
      )
    ) {
      inputManager.clearAllInputs();
      soundManager.updateFootsteps(0, false, 0, false);
      return true;
    }
    return false;
  };

  /** PHASE 5-NPC3a / 6-BAYSIDE-LIFE1 / FIX-ISLAND1a: 会話終了・中断時の100%クリーン復帰（元の街＆竹芝＆島NPC歩行AI・入力・HUD） */
  const closeNpcDialogueInternal = (playSe: boolean): boolean => {
    const activeNpcId = npcDialogueSession.getActiveNpcId();
    const wasActive = npcDialogueSession.close();
    pedestrianManager.endCitizenDialogue(activeNpcId);
    takeshibaArea?.endNpcDialogue(activeNpcId);
    islandArea?.endNpcDialogue(activeNpcId);
    if (wasActive) {
      inputManager.clearAllInputs();
      if (playSe) {
        soundManager.playDialogueUiSe('close');
      }
      return true;
    }
    return false;
  };

  /**
   * PHASE 6-ISLAND2a-4: 開発・実機テスト用の安全なエリアワープ＆URL直行処理。
   * - 運賃消費・所持金変更・セーブ破壊は一切行わない。
   * - 水上バイク搭乗中・双眼鏡・着座・クルーズ・電車乗車・各種モーダル中から押しても確実に解除して安全復帰する。
   */
  const performDebugWarpInternal = (
    targetId: DebugWarpTargetId,
    showToast: boolean,
  ): void => {
    if (arrestCinematic?.isActive()) return;
    const spec = findDebugWarpTargetSpec(targetId);

    // 進行中のトランジェント状態・モーダル・乗り物・着座・音声をすべて安全に解除
    if (vrSessionManager) {
      if (vrSessionManager.isVrActive()) {
        vrSessionManager.exitVrToCity();
      } else {
        vrSessionManager.closeLobby();
        vrSessionManager.cancelGuardianModal();
      }
    }
    if (activeWorldLinkNpcId !== null) {
      activeWorldLinkNpcId = null;
      takeshibaArea?.endNpcDialogue(null);
    }
    resetIslandPlayTransient();
    baysideCruiseSystem.resetTransientState(false);
    soundManager.updateBayCruiseAudio(0, false);
    takeshibaArea?.resetCruiseBoatsToDock();
    trainTransitSystem.resetToInitial(false);
    trainCabinView.endRide();
    soundManager.updateTrainCabinAudio(0, false);
    cityTrainStation.resetStationState();
    takeshibaArea?.resetStationState();

    closeNpcDialogueInternal(false);
    missionLoopSystem.closeModal();
    homeGarageSystem.closeModal();
    playerHome.setClosetModalOpen(false);
    applyPlayerOutfitVisual(homeGarageSystem.getSelectedOutfitId());
    bankSystem.closeModal();
    bankSystem.setCanUseAtm(false);
    konbiniShopSystem.clearTransientSessionState();
    japaneseLandmarks.resetKonbiniNorthState(konbiniNorthScratch);

    if (playgroundPlaySystem.isPlaying()) {
      playgroundPlaySystem.forceExit(playerController, collisionWorld);
    }
    if (streetLifeSystem.isSittingOnBench()) {
      standUpFromBench();
    }
    cancelHomeShower();
    if (homeGarageSystem.isSittingOnHomeSeat()) {
      homeGarageSystem.exitHomeSeat();
    }

    if (controlMode === 'vehicle' && activeVehicle) {
      const wasTwoWheeled = isTwoWheeledVehicle(activeVehicle.getType());
      activeVehicle.setOccupied(false);
      activeVehicle.stopImmediately();
      activeVehicle = null;
      if (playerController) {
        if (wasTwoWheeled) {
          playerController.exitBikeRide(scene, 0, 0, 0, 0);
        } else {
          playerController.setVisible(true);
        }
      }
      controlMode = 'foot';
      canEnterVehicle = false;
      canExitVehicle = false;
      nearbyVehicle = null;
    }

    // エリア固有音・進行中音を即時サイレント化
    soundManager.updateFountainAudio(999);
    soundManager.updateHomeWaterAudio(0, 0);
    soundManager.updatePoliceSiren(0.016, false, 999, 0, 0, 0);
    soundManager.updateFootsteps(0, false, 0, false);
    soundManager.stopIslandAmbientAudio();
    soundManager.stopWatercraftAudio();

    // ワープ先の安全座標を決定
    let wx = PLAYER_HOME_METRICS.homeFrontSpawnPose.x;
    let wy = PLAYER_HOME_METRICS.homeFrontSpawnPose.y;
    let wz = PLAYER_HOME_METRICS.homeFrontSpawnPose.z;
    let wyaw = 0;

    if (spec.id === 'takeshiba') {
      wx = TAKESHIBA_CRUISE_BOARDING_SPEC.disembarkX;
      wy = TAKESHIBA_CRUISE_BOARDING_SPEC.disembarkY;
      wz = TAKESHIBA_CRUISE_BOARDING_SPEC.disembarkZ;
      wyaw = TAKESHIBA_CRUISE_BOARDING_SPEC.disembarkYaw;
    } else if (spec.id === 'takeshiba_vr_arena') {
      wx = VR_ARENA_PLACEMENT.debugWarpSpawn.x;
      wy = VR_ARENA_PLACEMENT.debugWarpSpawn.y;
      wz = VR_ARENA_PLACEMENT.debugWarpSpawn.z;
      wyaw = VR_ARENA_PLACEMENT.debugWarpSpawn.yaw;
    } else if (spec.id === 'island_pier') {
      wx = ISLAND_ARRIVAL_SPAWN_POSE.x;
      wy = ISLAND_ARRIVAL_SPAWN_POSE.y;
      wz = ISLAND_ARRIVAL_SPAWN_POSE.z;
      wyaw = ISLAND_ARRIVAL_SPAWN_POSE.yaw;
    } else if (spec.id === 'island_fishing') {
      wx = -31.2;
      wy = sampleIslandGroundY(-31.2, 27.6);
      wz = 27.6;
      wyaw = Math.PI;
    } else if (spec.id === 'island_watercraft') {
      wx = ISLAND_WATERCRAFT_DOCK_SPEC.returnPierX;
      wy = ISLAND_WATERCRAFT_DOCK_SPEC.returnPierY;
      wz = ISLAND_WATERCRAFT_DOCK_SPEC.returnPierZ;
      wyaw = Math.PI * 0.5;
    } else if (spec.id === 'island_lighthouse') {
      wx = -3.8;
      wy = ISLAND_LIGHTHOUSE_LAYOUT.baseY + ISLAND_BINOCULARS_SPEC.deckOffsetY;
      wz = -29.6;
      wyaw = -Math.PI * 0.35;
    }

    applyActiveAreaVisibility(spec.area);
    trainTransitSystem.setActiveArea(spec.area);
    camera.fov = BINOCULAR_DEFAULT_TPS_FOV_DEG;
    camera.updateProjectionMatrix();
    tpsCamera.setIndoorConstraint(false);
    if (spec.area !== 'city') {
      playerHeadlightSpot.intensity = 0;
    }

    if (playerController) {
      playerController.teleportTo(wx, wy, wz, wyaw);
      playerController.setVisible(true);
      playerController.getPosition(playerPos);
      focusPos.copy(playerPos);
      tpsCamera.snapToTarget(playerPos, wyaw, wy);
      pendingWarpAfterPlayerLoad = null;
    } else {
      pendingWarpAfterPlayerLoad = targetId;
      playerPos.set(wx, wy, wz);
      focusPos.copy(playerPos);
      tpsCamera.snapToTarget(playerPos, wyaw, wy);
    }

    syncLightingAndTone();
    inputManager.clearAllInputs();
    if (showToast) {
      if (spec.area === 'city') {
        homeGarageSystem.showToast(
          `🧭 ${spec.label} へ ワープしました`,
          spec.shortDesc,
          'save',
          2200,
        );
      } else {
        baysideCruiseSystem.showToast(
          `🧭 ${spec.label} へ ワープしました`,
          spec.shortDesc,
          'info',
          2200,
        );
      }
    }
    emitStatus();
  };

  /** PHASE 5-NPC3a / 6-BAYSIDE-LIFE1 / FIX-ISLAND1a: 近接している最寄りNPC（元の街／竹芝／しおかぜじま）との状況連動会話を開始する */
  const startNpcDialogueWithNearby = (): boolean => {
    if (
      appScreenMode !== 'playing' ||
      controlMode !== 'foot' ||
      !playerController ||
      arrestCinematic?.isActive() ||
      homeGarageSystem.isModalOpen() ||
      homeGarageSystem.isRestFadeActive() ||
      missionLoopSystem.isModalOpen() ||
      bankSystem.isModalOpen() ||
      konbiniShopSystem.isModalOpen() ||
      trainTransitSystem.isTicketModalOpen() ||
      trainTransitSystem.isInTransit() ||
      baysideCruiseSystem.isTicketModalOpen() ||
      baysideCruiseSystem.isCruiseActive() ||
      fullMapOpen ||
      playgroundPlaySystem.isPlaying() ||
      streetLifeSystem.isSittingOnBench() ||
      homeGarageSystem.isSittingOnHomeSeat() ||
      homeGarageSystem.isShowerActive() ||
      islandBinocularsActive ||
      islandTreasureBookOpen ||
      islandDiscoveryCard !== null ||
      kuroshioNotebookOpen ||
      kuroshioEventModal !== null ||
      npcDialogueSession.isActive() ||
      activeWorldLinkNpcId !== null
    ) {
      return false;
    }
    playerController.getPosition(playerPos);
    const missionSnap = missionLoopSystem.getStatus();
    const homeSnap = homeGarageSystem.getStatus();

    if (activeWorldArea === 'takeshiba') {
      if (
        !takeshibaArea ||
        !takeshibaArea.findNearestTalkableNpc(
          playerPos.x,
          playerPos.z,
          nearbyTakeshibaNpcScratch,
        )
      ) {
        return false;
      }
      const npcId = nearbyTakeshibaNpcScratch.npcId;
      if (!takeshibaArea.beginNpcDialogue(npcId, playerPos.x, playerPos.z)) {
        return false;
      }
      if (
        npcId === 'takeshiba_npc_off_blaze' ||
        npcId === 'takeshiba_npc_hidden_broker'
      ) {
        activeWorldLinkNpcId = npcId;
        vrSessionManager?.markWorldLinkNpcMet(npcId);
        inputManager.clearAllInputs();
        soundManager.updateFootsteps(0, false, 0, false);
        soundManager.playDialogueUiSe('open');
        emitStatus();
        return true;
      }
      const baseTakeshibaDialogues = getTakeshibaDialoguesForKuroshioState(
        TAKESHIBA_DIALOGUES,
        kuroshioMysterySave.stage,
      );
      const takeshibaCatalog = vrSessionManager
        ? [
            ...buildTakeshibaVrRankDialogueEntries(
              vrSessionManager.getStatusSnapshot(),
              Date.now(),
            ),
            ...baseTakeshibaDialogues,
          ]
        : baseTakeshibaDialogues;
      npcDialogueSession.start(
        {
          npcId,
          npcKind: 'citizen',
          npcRole: nearbyTakeshibaNpcScratch.dialogueRole,
          speakerNameOverride: nearbyTakeshibaNpcScratch.speakerName,
          speakerSubtitleOverride: nearbyTakeshibaNpcScratch.speakerSubtitle,
          areaLabelOverride: resolveTakeshibaAreaLabel(playerPos.x, playerPos.z),
          timeOfDay: timeOfDayController?.getMode() ?? 'day',
          weather: weatherController?.getMode() ?? 'sunny',
          playerX: playerPos.x,
          playerZ: playerPos.z,
          cityRankLevel: missionSnap.cityRankLevel,
          totalClears: missionSnap.totalClears,
          nowMs: Date.now(),
          kuroshioCompleted: kuroshioMysterySave.stage === 'completed',
        },
        takeshibaCatalog,
      );
      npcDialogueOpenedAtMs = performance.now();
      inputManager.clearAllInputs();
      soundManager.updateFootsteps(0, false, 0, false);
      soundManager.playDialogueUiSe('open');
      return true;
    }

    if (activeWorldArea === 'island') {
      if (
        !islandArea ||
        !islandArea.findNearestTalkableNpc(
          playerPos.x,
          playerPos.z,
          nearbyIslandNpcScratch,
          playerPos.y,
        )
      ) {
        return false;
      }
      const npcId = nearbyIslandNpcScratch.npcId;
      if (!islandArea.beginNpcDialogue(npcId, playerPos.x, playerPos.z)) {
        return false;
      }
      npcDialogueSession.start(
        {
          npcId,
          npcKind: 'citizen',
          npcRole: nearbyIslandNpcScratch.dialogueRole,
          speakerNameOverride: nearbyIslandNpcScratch.speakerName,
          speakerSubtitleOverride: nearbyIslandNpcScratch.speakerSubtitle,
          areaLabelOverride: resolveIslandAreaLabel(playerPos.x, playerPos.z),
          timeOfDay: timeOfDayController?.getMode() ?? 'day',
          weather: weatherController?.getMode() ?? 'sunny',
          playerX: playerPos.x,
          playerZ: playerPos.z,
          cityRankLevel: missionSnap.cityRankLevel,
          totalClears: missionSnap.totalClears,
          nowMs: Date.now(),
        },
        getIslandDialoguesForTreasureState(
          islandTreasureState.discoveredIds,
          buildIslandTreasureNpcHint,
          {
            stage: kuroshioMysterySave.stage,
            discoveredClueIds: kuroshioMysterySave.discoveredClueIds,
          },
        ),
      );
      npcDialogueOpenedAtMs = performance.now();
      inputManager.clearAllInputs();
      soundManager.updateFootsteps(0, false, 0, false);
      soundManager.playDialogueUiSe('open');
      return true;
    }

    // 元の街: 最新の徒歩座標で2.8m以内を再確認（ゼロアロケーション）
    if (
      !pedestrianManager.findNearestTalkableCitizen(
        playerPos.x,
        playerPos.z,
        NPC_TALK_RANGE_METERS,
        nearbyTalkableCitizenScratch,
      )
    ) {
      return false;
    }
    const npcId = nearbyTalkableCitizenScratch.npcId;
    const npcKind = nearbyTalkableCitizenScratch.npcKind;
    const npcRole = nearbyTalkableCitizenScratch.npcRole;
    if (!pedestrianManager.beginCitizenDialogue(npcId, playerPos.x, playerPos.z)) {
      return false;
    }
    npcDialogueSession.start(
      {
        npcId,
        npcKind,
        npcRole,
        timeOfDay: timeOfDayController?.getMode() ?? 'day',
        weather: weatherController?.getMode() ?? 'sunny',
        playerX: playerPos.x,
        playerZ: playerPos.z,
        cityRankLevel: missionSnap.cityRankLevel,
        totalClears: missionSnap.totalClears,
        deliveryClears: missionSnap.deliveryClears,
        busClears: missionSnap.busClears,
        timeAttackClears: missionSnap.timeAttackClears,
        storedGarageCount: homeSnap.storedCount,
        nowMs: Date.now(),
        kuroshioCompleted: kuroshioMysterySave.stage === 'completed',
      },
      getCityCitizenDialoguesForKuroshioState(
        CITIZEN_DIALOGUES,
        kuroshioMysterySave.stage,
      ),
    );
    npcDialogueOpenedAtMs = performance.now();
    persistNpcRelationsIfDirty();
    inputManager.clearAllInputs();
    soundManager.updateFootsteps(0, false, 0, false);
    soundManager.playDialogueUiSe('open');
    return true;
  };

  /** PHASE 6-ISLAND1b: しおかぜ灯台の観光用双眼鏡ビューを開始 */
  const enterIslandBinocularsInternal = (): boolean => {
    if (
      activeWorldArea !== 'island' ||
      controlMode !== 'foot' ||
      !playerController ||
      streetLifeSystem.isSittingOnBench() ||
      baysideCruiseSystem.isCruiseActive() ||
      islandBinocularsActive ||
      islandWatercraftSim.active ||
      islandWatercraftMenuOpen ||
      islandTreasureBookOpen ||
      islandDiscoveryCard !== null ||
      kuroshioNotebookOpen ||
      kuroshioEventModal !== null ||
      npcDialogueSession.isActive()
    ) {
      return false;
    }
    playerController.getPosition(playerPos);
    const dist = Math.hypot(
      playerPos.x - ISLAND_BINOCULARS_SPEC.x,
      playerPos.z - ISLAND_BINOCULARS_SPEC.z,
    );
    if (dist > ISLAND_BINOCULARS_SPEC.interactRange + 0.6) {
      return false;
    }
    islandBinocularsActive = true;
    islandBinocularsZoom = 1;
    islandBinocularsYaw = ISLAND_BINOCULARS_SPEC.initialLookYaw;
    islandBinocularsPitch = ISLAND_BINOCULARS_SPEC.initialLookPitch;
    islandBinocularsLandmark = null;
    camera.fov = getBinocularFovDeg(1);
    camera.updateProjectionMatrix();
    playerController.setVisible(false);
    islandArea?.setBinocularsVisible(false);
    islandArea?.setBinocularsHeadAim(islandBinocularsYaw, islandBinocularsPitch);
    inputManager.clearAllInputs();
    soundManager.updateFootsteps(0, false, 0, false);
    soundManager.playBinocularsToggle(true);
    return true;
  };

  /** 5-F2 / 6-BAYSIDE-LIFE1 / 6-ISLAND1b: 犬なで・自販機購入・ベンチ/テラス席/ビーチチェア着座＆起立のコンテキストアクション実行 */
  const handleStreetLifeAction = (): boolean => {
    if (!playerController || controlMode !== 'foot') return false;
    if (streetLifeSystem.isSittingOnBench()) {
      standUpFromBench();
      return true;
    }
    const kind = streetLifeSystem.getPromptKind();
    const targetId = streetLifeSystem.getPromptTargetId();
    if (kind === 'none' || !targetId) return false;

    if (kind === 'dog' && dogSystem) {
      const result = dogSystem.petDog(targetId, playerPos.x, playerPos.z);
      if (!result) return false;
      soundManager.playDogBark(true);
      if (result.rewardGranted) {
        walletSystem.addBonus(result.rewardYen);
        streetLifeSystem.showToast(
          `🐾 ${result.dogName}をなでた！ 嬉しそう！（+¥${result.rewardYen}）`,
          'お礼ボーナスを受け取りました',
          'dog',
          3400,
        );
      } else {
        streetLifeSystem.showToast(
          `🐾 ${result.dogName}をなでた！ しっぽフリフリ`,
          `お礼ボーナスはあと${result.cooldownRemainingSec}秒後`,
          'dog',
          2800,
        );
      }
      return true;
    }

    if (kind === 'vending') {
      if (!walletSystem.spend(VENDING_DRINK_PRICE_YEN)) {
        streetLifeSystem.showToast(
          '💴 所持金が足りません',
          `ドリンクは ¥${VENDING_DRINK_PRICE_YEN} です（コインを集めよう）`,
          'warn',
          2600,
        );
        return true;
      }
      soundManager.playVendingPurchase();
      streetLifeSystem.activateDrinkBuff();
      return true;
    }

    if (kind === 'bench') {
      const seat = streetLifeSystem.enterBench(targetId);
      if (!seat) return false;
      const gy = Math.max(
        0,
        getActiveCollisionWorld().getGroundHeight(seat.benchX, seat.benchZ),
      );
      playerController.enterBenchSit(
        seat.seatRootX,
        gy + (seat.seatOffsetY ?? 0),
        seat.seatRootZ,
        seat.facingYaw,
        seat.reclinePitchRad ?? 0,
      );
      playerController.getPosition(playerPos);
      tpsCamera.alignBehind(seat.facingYaw);
      soundManager.updateFootsteps(0, false, 0, false);
      return true;
    }
    return false;
  };

  // 5-C2 / 5-NPC1: 逮捕〜パトカー連行シネマティック＆追跡停止時の SWAT 警察隊員（共有 Swat.glb 再利用・castShadow 追加なし）
  if (policeSystem) {
    policeSystem.setOfficerTemplateProvider(() =>
      pedestrianManager.getOfficerTemplate(),
    );
    arrestCinematic = new ArrestCinematicController(
      scene,
      collisionWorld,
      policeSystem,
      () => pedestrianManager.getOfficerTemplate(),
    );
    policeSystem.setArrestSequenceHandler((context) => {
      if (isDisposed || !arrestCinematic || arrestCinematic.isActive()) {
        return 'default';
      }

      // エッジケース保護: 入力クリア・自宅モーダル閉鎖・コンビニ未精算カゴ＆警告クリア・タイムアタック中断・車両発火鎮火＆完全停止・既存バナー消去
      inputManager.clearAllInputs();
      closeNpcDialogueInternal(false);
      homeGarageSystem.closeModal();
      playerHome.setClosetModalOpen(false);
      applyPlayerOutfitVisual(homeGarageSystem.getSelectedOutfitId());
      bankSystem.closeModal();
      bankSystem.setCanUseAtm(false);
      konbiniShopSystem.clearTransientSessionState();
      japaneseLandmarks.resetKonbiniNorthState(konbiniNorthScratch);
      // 5-LOOP1: 逮捕連行中はミッションメニュー閉鎖＆進行中ミッションを安全中断
      missionLoopSystem.closeModal();
      missionLoopSystem.abortActiveMission(
        false,
        '逮捕されたため進行中ミッションを中断しました',
      );
      if (playgroundPlaySystem.isPlaying()) {
        playgroundPlaySystem.forceExit(playerController, collisionWorld);
      }
      if (streetLifeSystem.isSittingOnBench()) {
        standUpFromBench();
      }
      cancelHomeShower();
      if (homeGarageSystem.isSittingOnHomeSeat()) {
        homeGarageSystem.exitHomeSeat();
      }
      if (timeAttackSystem.isRunning()) {
        timeAttackSystem.abort();
      }
      timeAttackSystem.dismissResult();
      for (let i = 0; i < vehicleControllers.length; i += 1) {
        vehicleControllers[i].extinguishForCinematic();
      }
      vehicleAudioFrame.isDriving = false;
      vehicleAudioFrame.speedKmh = 0;
      vehicleAudioFrame.throttle = 0;
      vehicleAudioFrame.brake = 0;
      vehicleAudioFrame.handbrake = false;
      vehicleAudioFrame.isReversing = false;
      soundManager.updateVehicleAudio(vehicleAudioFrame);
      soundManager.updateFootsteps(0, false, 0, false);
      policeAlertMessage = null;
      vehicleAlertMessage = null;

      const started = arrestCinematic.start(context, camera, {
        forceDismountPlayer: (standX, standY, standZ, standYaw) => {
          if (controlMode === 'vehicle' && activeVehicle && playerController) {
            const wasTwoWheeled = isTwoWheeledVehicle(activeVehicle.getType());
            activeVehicle.setOccupied(false);
            activeVehicle.stopImmediately();
            activeVehicle = null;
            if (wasTwoWheeled) {
              playerController.exitBikeRide(scene, standX, standY, standZ, standYaw);
            } else {
              playerController.teleportTo(standX, standY, standZ, standYaw);
              playerController.setVisible(true);
            }
            playerController.getPosition(playerPos);
            controlMode = 'foot';
            canEnterVehicle = false;
            canExitVehicle = false;
            nearbyVehicle = null;
            emitStatus();
          }
        },
        executeSafeRelease: (x, y, z, yaw) => {
          // 暗転中に安全歩道へ徒歩復帰・手配解除・パトカー撤収・カメラ背後復元を一括実行
          if (controlMode === 'vehicle' && activeVehicle) {
            const wasTwoWheeled = isTwoWheeledVehicle(activeVehicle.getType());
            activeVehicle.setOccupied(false);
            activeVehicle.stopImmediately();
            activeVehicle = null;
            if (wasTwoWheeled && playerController) {
              playerController.exitBikeRide(scene, x, y, z, yaw);
            }
          }
          controlMode = 'foot';
          canEnterVehicle = false;
          canExitVehicle = false;
          nearbyVehicle = null;
          if (playerController) {
            playerController.teleportTo(x, y, z, yaw);
            playerController.setVisible(true);
            playerController.getPosition(playerPos);
            focusPos.copy(playerPos);
            tpsCamera.snapToTarget(playerPos, yaw, y);
          }
          policeSystem?.completeArrestResolution();
          inputManager.clearAllInputs();
          emitStatus();
        },
        onSequenceFullyFinished: () => {
          inputManager.clearAllInputs();
          emitStatus();
        },
      });

      if (started) {
        emitStatus();
        return 'handled';
      }
      return 'default';
    });
  }

  /** PHASE 5-HOME1: マイガレージ保管／切替時の安全降車＆コンテキスト生成 */
  const dismountPlayerForGarage = (): void => {
    if (controlMode !== 'vehicle' || !activeVehicle || !playerController) return;
    const wasTwoWheeled = isTwoWheeledVehicle(activeVehicle.getType());
    const dismount = PLAYER_HOME_METRICS.garageSafeDismountPose;
    activeVehicle.setOccupied(false);
    activeVehicle.stopImmediately();
    activeVehicle = null;
    if (wasTwoWheeled) {
      playerController.exitBikeRide(
        scene,
        dismount.x,
        dismount.y,
        dismount.z,
        dismount.yaw,
      );
    } else {
      playerController.teleportTo(
        dismount.x,
        dismount.y,
        dismount.z,
        dismount.yaw,
      );
      playerController.setVisible(true);
    }
    playerController.getPosition(playerPos);
    focusPos.copy(playerPos);
    controlMode = 'foot';
    canEnterVehicle = false;
    canExitVehicle = false;
    nearbyVehicle = null;
    tpsCamera.alignBehind(dismount.yaw);
  };

  const applyImmediateTimeOfDay = (mode: TimeOfDayMode): void => {
    timeOfDayController?.setModeImmediate(
      mode,
      weatherController?.getLightingModifier() ?? null,
    );
    syncLightingAndTone();
  };

  const buildHomeGarageActionContext = (): HomeGarageActionContext => ({
    collisionWorld,
    vehicleControllers,
    activeVehicle,
    isDriving: controlMode === 'vehicle',
    timeOfDay: timeOfDayController?.getMode() ?? 'day',
    weather: weatherController?.getMode() ?? 'sunny',
    rainAmount: weatherController?.getRainAmount() ?? 0,
    totalCoinsCollected: coinSystem.getStatus().totalCollected,
    wantedLevel: policeSystem?.getWantedLevel() ?? 0,
    onSetTimeOfDayImmediate: applyImmediateTimeOfDay,
    onDismountForGarage: dismountPlayerForGarage,
    onPlaySaveChime: () => soundManager.playSaveChime(),
  });

  /** PHASE 5-LOOP1: 選択中カスタムペイントを対応個人車両（非バス・ボディ塗装マテリアル保有車）へ一括適用（イベント時のみ） */
  const applySelectedPaintToAllPersonalVehicles = (): void => {
    const spec = getCustomPaintSpec(missionLoopSystem.getSelectedPaintId());
    const rain = weatherController?.getRainAmount() ?? 0;
    for (let i = 0; i < vehicleControllers.length; i += 1) {
      const vc = vehicleControllers[i];
      if (isBusVehicle(vc) || !vc.hasPaintableBody()) continue;
      vc.setCustomPaint(spec, rain);
    }
  };

  /**
   * FIX-GARAGE-PAINT: ガレージ内の対象車両へリアルタイム試着（プレビュー）色を反映する。
   * - paintId === null で確定済み selectedPaintId へ復元する。
   * - 試着時はセーブ・所持金を変更せず、対象1台（ガレージ入庫車優先）のみへ適用する。
   */
  const applyPreviewPaintToGaragedVehicle = (
    paintId: CustomPaintId | null,
  ): void => {
    applySelectedPaintToAllPersonalVehicles();
    if (paintId === null) return;
    const targetVc =
      homeGarageSystem.getStorableVehicle() ??
      (controlMode === 'vehicle' ? activeVehicle : null);
    if (!targetVc || isBusVehicle(targetVc) || !targetVc.hasPaintableBody()) {
      return;
    }
    const spec = getCustomPaintSpec(paintId);
    const rain = weatherController?.getRainAmount() ?? 0;
    targetVc.setCustomPaint(spec, rain);
  };

  /** PHASE 5-LOOP1: ミッション進行・ウォレット・アンロックをローカルセーブへ即時保存（イベント時のみ） */
  const persistMissionProgressNow = (): void => {
    homeGarageSystem.saveProgressionImmediate(
      timeOfDayController?.getMode() ?? 'day',
      weatherController?.getMode() ?? 'sunny',
      coinSystem.getStatus().totalCollected,
    );
  };

  /** PHASE 5-LOOP1: マイカー呼び出し（既存コントローラの安全移動のみ・新規生成／二重増殖なし） */
  const callMyGarageCarNow = (): void => {
    if (!missionLoopSystem.hasCarDeliveryPerk()) {
      missionLoopSystem.showToast(
        '📲 マイカー呼び出しは未アンロックです',
        'ミッションメニューの「アンロック・特典」から ¥2,500 で解放できます',
        'warn',
        3200,
      );
      emitStatus();
      return;
    }
    if (
      arrestCinematic?.isActive() ||
      (policeSystem?.getWantedLevel() ?? 0) > 0 ||
      playgroundPlaySystem.isPlaying() ||
      streetLifeSystem.isSittingOnBench() ||
      homeGarageSystem.isSittingOnHomeSeat() ||
      homeGarageSystem.isShowerActive() ||
      homeGarageSystem.isRestFadeActive()
    ) {
      missionLoopSystem.showToast(
        '⚠ 今はマイカーを呼び出せません',
        '手配中・遊具/ベンチ利用中・着座/入浴・休憩中は呼び出しできません',
        'warn',
        3000,
      );
      emitStatus();
      return;
    }
    if (controlMode === 'vehicle') {
      missionLoopSystem.showToast(
        '⚠ 運転中はマイカーを呼び出せません',
        'いったん降車してから呼び出してください',
        'warn',
        3000,
      );
      emitStatus();
      return;
    }
    const callable = homeGarageSystem.getCallableGarageVehicleId();
    let target: VehicleController | null = null;
    if (callable) {
      for (let i = 0; i < vehicleControllers.length; i += 1) {
        if (vehicleControllers[i].getId() === callable.vehicleId) {
          target = vehicleControllers[i];
          break;
        }
      }
    }
    if (!callable || !target) {
      missionLoopSystem.showToast(
        '🏠 マイガレージに愛車がありません',
        '自宅ガレージに車両を保管・展示すると呼び出せるようになります',
        'warn',
        3400,
      );
      emitStatus();
      return;
    }
    const refX = focusPos.x;
    const refZ = focusPos.z;
    const camYaw = tpsCamera.getYaw();
    const dims = target.getDimensions();
    let pose = findNearestSafeRoadPose(
      refX + Math.sin(camYaw) * 9,
      refZ + Math.cos(camYaw) * 9,
      camYaw,
      dims.width,
      dims.length,
      target.getId(),
      collisionWorld,
    );
    if (Math.hypot(pose.x - refX, pose.z - refZ) < 5.5) {
      pose = findNearestSafeRoadPose(
        pose.x + Math.sin(pose.yaw) * 12,
        pose.z + Math.cos(pose.yaw) * 12,
        pose.yaw,
        dims.width,
        dims.length,
        target.getId(),
        collisionWorld,
      );
    }
    const rain = weatherController?.getRainAmount() ?? 0;
    target.setGarageStored(false);
    target.repairAndRespawn(pose.x, pose.y, pose.z, pose.yaw, rain);
    if (!isBusVehicle(target) && target.hasPaintableBody()) {
      target.setCustomPaint(
        getCustomPaintSpec(missionLoopSystem.getSelectedPaintId()),
        rain,
      );
    }
    soundManager.playVehicleRecover();
    missionLoopSystem.showToast(
      `🚗 ${callable.displayName} を呼び出しました！`,
      '近くの道路に到着しています（ミニマップで位置を確認）',
      'reward',
      3600,
    );
    emitStatus();
  };

  // 初期カメラ位置を中央交差点（または自宅セーブ復帰予定位置）に合わせる
  if (homeGarageSystem.hasInitialSave()) {
    const pref = homeGarageSystem.getInitialSpawnPreference();
    if (pref === 'home_front') {
      const p = PLAYER_HOME_METRICS.homeFrontSpawnPose;
      playerPos.set(p.x, p.y, p.z);
    } else if (pref === 'home_bed') {
      const p = PLAYER_HOME_METRICS.homeBedSpawnPose;
      playerPos.set(p.x, p.y, p.z);
    }
  }
  tpsCamera.update(
    0.016,
    playerPos,
    collisionWorld.getGroundHeightAtY(playerPos.x, playerPos.z, playerPos.y),
  );

  // 1-B / 1-C: player.glb 非同期ロード（既存徒歩移動・アニメーション・コリジョン連携）
  loadPlayerModel(maxAnisotropy)
    .then((playerModel) => {
      if (isDisposed) {
        playerModel.dispose();
        return;
      }
      loadedPlayer = playerModel;
      scene.add(playerModel.root);
      // PHASE 5-NPC2: player.glb の不変バインドポーズスナップショット＆クリップをリアル3D NPC ＆ SWAT へ安全リターゲット共有
      pedestrianManager.provideSharedPlayerAnimations(
        playerModel.restSnapshot,
        playerModel.rawClips,
      );
      playerWetnessController = new PlayerWetnessController(
        scene,
        playerModel,
        rainPuddles.getSharedDropletTexture(),
      );
      playerOutfitAccessories = new PlayerOutfitAccessoriesController(playerModel);
      applyPlayerOutfitVisual(homeGarageSystem.getSelectedOutfitId());
      playerController = new PlayerController(playerModel, {
        getGroundHeight: (x, z, currentY) => {
          const cw = getActiveCollisionWorld();
          return currentY !== undefined
            ? cw.getGroundHeightAtY(x, z, currentY)
            : cw.getGroundHeight(x, z);
        },
        get worldHalfExtent() {
          return getActiveCollisionWorld().worldHalfExtent;
        },
        get worldBounds() {
          return getActiveCollisionWorld().worldBounds;
        },
        resolveHorizontalCollision: (x, y, z, radius, playerHeight) => {
          const cw = getActiveCollisionWorld();
          const staticRes = cw.resolveHorizontalCollision(
            x,
            y,
            z,
            radius,
            playerHeight,
          );
          let curX = staticRes.x;
          let curZ = staticRes.z;
          let didCollide = staticRes.collided;

          if (activeWorldArea === 'takeshiba' && takeshibaArea) {
            const npcHit = takeshibaArea.resolveNpcCollision(
              curX,
              y,
              curZ,
              radius,
              takeshibaNpcColScratch,
            );
            if (npcHit) {
              const clampedRes = cw.resolveHorizontalCollision(
                takeshibaNpcColScratch.x,
                y,
                takeshibaNpcColScratch.z,
                radius,
                playerHeight,
              );
              curX = clampedRes.x;
              curZ = clampedRes.z;
              didCollide = true;
            }
          } else if (activeWorldArea === 'island' && islandArea) {
            const npcHit = islandArea.resolveNpcCollision(
              curX,
              y,
              curZ,
              radius,
              islandNpcColScratch,
            );
            if (npcHit) {
              const clampedRes = cw.resolveHorizontalCollision(
                islandNpcColScratch.x,
                y,
                islandNpcColScratch.z,
                radius,
                playerHeight,
              );
              curX = clampedRes.x;
              curZ = clampedRes.z;
              didCollide = true;
            }
          }

          // FIX-NPC1-POLISH: 可視群衆NPC（歩行・待機・着席）との水平円柱押し戻し解決（全3エリア共通）
          if (
            crowdNpcManager &&
            crowdNpcManager.resolvePlayerCollision(
              curX,
              y,
              curZ,
              radius,
              crowdNpcColScratch,
            )
          ) {
            const clampedRes = cw.resolveHorizontalCollision(
              crowdNpcColScratch.x,
              y,
              crowdNpcColScratch.z,
              radius,
              playerHeight,
            );
            curX = clampedRes.x;
            curZ = clampedRes.z;
            didCollide = true;
          }

          if (activeWorldArea === 'island' && islandArea) {
            if (clampIslandPlayerToSafeLand(curX, curZ, islandShoreClampScratch)) {
              const safeObb = cw.resolveHorizontalCollision(
                islandShoreClampScratch.x,
                y,
                islandShoreClampScratch.z,
                radius,
                playerHeight,
              );
              curX = safeObb.x;
              curZ = safeObb.z;
              if (clampIslandPlayerToSafeLand(curX, curZ, islandShoreClampScratch)) {
                curX = islandShoreClampScratch.x;
                curZ = islandShoreClampScratch.z;
              }
              didCollide = true;
              const nowMs =
                typeof performance !== 'undefined' ? performance.now() : Date.now();
              if (nowMs - lastIslandShoreToastMs >= 3200) {
                lastIslandShoreToastMs = nowMs;
                baysideCruiseSystem.showToast(
                  '🌊 ここから さきは ふかい うみ だよ！',
                  'なみうちぎわ や さんばし を あるいてね',
                  'warn',
                  2400,
                  nowMs,
                );
                islandShoreToastPending = true;
              }
            }
          }

          if (didCollide) {
            return {
              x: curX,
              z: curZ,
              collided: true,
            };
          }
          return staticRes;
        },
      });
      // PHASE 5-HOME1 / 5-HOME2 / 6-ISLAND2a-4: URL直行ワープ優先、通常時はセーブ復帰設定に応じて再開
      if (pendingWarpAfterPlayerLoad !== null) {
        const warpTarget = pendingWarpAfterPlayerLoad;
        pendingWarpAfterPlayerLoad = null;
        performDebugWarpInternal(warpTarget, false);
        return;
      }
      if (homeGarageSystem.hasInitialSave()) {
        const pref = homeGarageSystem.getInitialSpawnPreference();
        if (pref === 'home_front') {
          const p = PLAYER_HOME_METRICS.homeFrontSpawnPose;
          playerController.teleportTo(p.x, p.y, p.z, p.yaw);
          playerController.getPosition(playerPos);
          if (appScreenMode === 'playing') {
            tpsCamera.snapToTarget(playerPos, p.yaw, p.y);
          } else {
            tpsCamera.alignBehind(p.yaw);
          }
        } else if (pref === 'home_bed') {
          const p = PLAYER_HOME_METRICS.homeBedSpawnPose;
          playerController.teleportTo(p.x, p.y, p.z, p.yaw);
          playerController.getPosition(playerPos);
          tpsCamera.setIndoorConstraint(
            true,
            2.35,
            PLAYER_HOME_METRICS.houseInteriorBounds.ceiling2FY - 0.32,
          );
          if (appScreenMode === 'playing') {
            tpsCamera.snapToTarget(playerPos, p.yaw, p.y);
          } else {
            tpsCamera.alignBehind(p.yaw);
          }
        } else {
          playerController.getPosition(playerPos);
          if (appScreenMode === 'playing') {
            tpsCamera.update(
              0.016,
              playerPos,
              collisionWorld.getGroundHeightAtY(playerPos.x, playerPos.z, playerPos.y),
            );
          }
        }
      } else {
        playerController.getPosition(playerPos);
        if (appScreenMode === 'playing') {
          tpsCamera.update(
            0.016,
            playerPos,
            collisionWorld.getGroundHeightAtY(playerPos.x, playerPos.z, playerPos.y),
          );
        }
      }
      emitStatus();
    })
    .catch((err: unknown) => {
      if (isDisposed) return;
      playerError =
        err instanceof Error ? err.message : 'Failed to load player.glb';
      emitStatus();
    });

  const handleResize = () => {
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    camera.aspect = w / h;
    if (!islandBinocularsActive) {
      camera.fov = clampGameplayCameraFov(camera.fov);
    }
    camera.updateProjectionMatrix();
    trainCabinView.resize(w / h);
    rendererBundle.resize(w, h);
    resetViewportScrollSafe();
    syncLightingAndTone();
  };
  const handleVisibilityResume = () => {
    if (document.visibilityState === 'visible') {
      resetViewportScrollSafe();
      syncLightingAndTone();
    }
  };
  const handlePageShow = () => {
    resetViewportScrollSafe();
    syncLightingAndTone();
  };
  const handleWebGlContextRestored = () => {
    syncLightingAndTone({ rebuildEnv: true });
  };
  window.addEventListener('resize', handleResize);
  window.addEventListener('orientationchange', handleResize);
  document.addEventListener('visibilitychange', handleVisibilityResume);
  window.addEventListener('pageshow', handlePageShow);
  canvas.addEventListener('webglcontextrestored', handleWebGlContextRestored);

  emitStatus();

  const animate = (now: number) => {
    if (isDisposed) return;
    rafId = requestAnimationFrame(animate);

    const dt = Math.min((now - lastFrameTime) / 1000, 0.05);
    lastFrameTime = now;

    const input = inputManager.consumeSnapshot();
    let modeOrPromptChanged = false;

    // PHASE 5-UI1: ポーズ中は入力ロック＆シミュレーション進行停止、現在の静止シーン描画のみ継続
    if (appScreenMode === 'paused') {
      renderer.render(scene, camera);
      frameCount += 1;
      const fpsElapsedPaused = now - lastFpsTime;
      if (fpsElapsedPaused >= 500) {
        currentFps = Math.round((frameCount * 1000) / fpsElapsedPaused);
        frameCount = 0;
        lastFpsTime = now;
      }
      if (now - lastHudUpdateTime >= 250) {
        lastHudUpdateTime = now;
        emitStatus();
      }
      return;
    }

    // FIX-ZF2: 羅針盤ワープ等の通知トーストは全エリア共通で確実に減衰・自動消滅させる
    if (kuroshioToastTimerSec > 0) {
      kuroshioToastTimerSec -= dt;
      if (kuroshioToastTimerSec <= 0) {
        clearKuroshioToast(false);
        modeOrPromptChanged = true;
      }
    }

    const isArrestCinematicActive = arrestCinematic?.isActive() ?? false;
    const isTitleMode = appScreenMode === 'title';

    if (isTitleMode) {
      // PHASE 5-UI1: ライブ都市背景＋シネマティックタイトルカメラ（毎フレーム新規確保ゼロ・入力完全ロック）
      tpsCamera.updateTitleLiveCamera(dt, focusPos);
      trafficLights.update(dt);

      drivableObstacles.length = 0;
      for (let i = 0; i < vehicleControllers.length; i += 1) {
        const vc = vehicleControllers[i];
        if (vc.isGarageStored()) continue;
        vc.getPosition(tempVehiclePos);
        const dims = vc.getDimensions();
        const slot = drivableObstaclesPool[i];
        if (slot) {
          slot.id = vc.getId();
          slot.x = tempVehiclePos.x;
          slot.z = tempVehiclePos.z;
          slot.yaw = vc.getYaw();
          slot.halfW = dims.width * 0.5;
          slot.halfD = dims.length * 0.5;
          drivableObstacles.push(slot);
        }
      }
      pedestrianObstacles.length = 0;
      pedestrianManager.appendPedestrianObstacles(pedestrianObstacles);
      crowdNpcManager?.appendTrafficObstacles(pedestrianObstacles);

      trafficManager.update(
        dt,
        null,
        drivableObstacles,
        pedestrianObstacles,
        trafficLights,
      );

      allVehicleObstacles.length = 0;
      for (let i = 0; i < drivableObstacles.length; i += 1) {
        allVehicleObstacles.push(drivableObstacles[i]);
      }
      trafficManager.appendVehicleObstacles(allVehicleObstacles);

      const rainAmountTitle = weatherController?.getRainAmount() ?? 0;
      pedestrianManager.update(
        dt,
        null,
        allVehicleObstacles,
        trafficLights,
        0,
        rainAmountTitle,
        focusPos,
        camera,
        timeOfDayController?.getMode() ?? 'day',
        timeOfDayController?.getNightFactor() ?? 0,
        null,
      );
      crowdNpcManager?.update({
        dt,
        camera,
        playerX: focusPos.x,
        playerZ: focusPos.z,
        getGroundY: getCrowdGroundHeight,
        trafficLights,
        nightFactor: timeOfDayController?.getNightFactor() ?? 0,
      });
      pedestrianStatus.activePoolCount =
        pedestrianManager.getStatus().activePoolCount +
        (crowdNpcManager?.getStatus().visibleCount ?? 0);

      if (wildlifeSystem) {
        wildlifeSystem.update(
          dt,
          timeOfDayController?.getMode() ?? 'day',
          null,
          0,
          allVehicleObstacles,
          focusPos,
          wildlifeTickScratch,
        );
      }
      japaneseLandmarks.updateKonbiniNorth(
        dt,
        now,
        playerPos.x,
        playerPos.z,
        false,
        focusPos.x,
        focusPos.z,
        camera.position.x,
        camera.position.z,
        false,
        konbiniNorthScratch,
      );
    } else if (isArrestCinematicActive && arrestCinematic) {
      // 5-C2: 逮捕・連行シネマティック中（入力ロック・AI交通＆爆発＆タイムアタック安全停止）
      vehicleAudioFrame.isDriving = false;
      vehicleAudioFrame.speedKmh = 0;
      vehicleAudioFrame.throttle = 0;
      vehicleAudioFrame.brake = 0;
      vehicleAudioFrame.handbrake = false;
      vehicleAudioFrame.isReversing = false;
      soundManager.updateVehicleAudio(vehicleAudioFrame);
      soundManager.updateHomeWaterAudio(0, 0);

      damageEffects.update(dt, currentDpr);
      trafficLights.update(dt);

      const prevStage = arrestCinematic.getStage();
      arrestCinematic.update({
        dt,
        camera,
        nightFactor: timeOfDayController?.getNightFactor() ?? 0,
        playerController,
        soundManager,
        focusPosOut: focusPos,
      });
      const curStage = arrestCinematic.getStage();
      if (curStage === 'recovering') {
        if (playerController) {
          playerController.getPosition(playerPos);
          playerController.updateRidingAnimation(dt);
          focusPos.copy(playerPos);
        }
      }
      if (curStage !== prevStage) {
        modeOrPromptChanged = true;
      }
    } else if (vrSessionManager?.isVrActive() && vrStageEnv) {
      // PHASE 7-ZF1 / 7-ZF2 (9-A1〜A3): 独立VRクリーンSF試験室＆バトル専用ループ（街・竹芝・島・NPC・交通・天候・時計を完全隔離）
      const vrStatusNow = vrSessionManager.getStatusSnapshot();
      const vrCanControl =
        vrStatusNow.phase === 'stage' &&
        !vrStatusNow.isStagePaused &&
        !vrStatusNow.guardianModalOpen &&
        !vrStatusNow.lobbyModalOpen &&
        vrStatusNow.storyTheaterStageId === null &&
        !(vrCombatManager?.isDiveTransitionActive() ?? false) &&
        !(vrCombatManager?.isVsCardActive() ?? false) &&
        !(vrCombatManager?.isEvolutionSelectionOpen() ?? false);

      if (!vrCanControl) {
        input.moveX = 0;
        input.moveY = 0;
        input.sprint = false;
        input.jumpPressed = false;
        input.interactPressed = false;
        input.lookDeltaX = 0;
        input.lookDeltaY = 0;
        input.zoomDelta = 0;
        soundManager.updateFootsteps(dt, false, 0, false);
      } else {
        // VR戦闘中は Space キーを回避ステップに割り当てるためジャンプを抑制し、スティック中〜大入力で軽快に疾走
        input.jumpPressed = false;
        if (Math.hypot(input.moveX, input.moveY) > 0.52) {
          input.sprint = true;
        }
        vrCombatManager?.setMoveInput(input.moveX, input.moveY);

        tpsCamera.applyLookDelta(input.lookDeltaX, input.lookDeltaY);
        tpsCamera.applyZoomDelta(input.zoomDelta);
        if (playerController) {
          playerController.setSpeedMultiplier(
            vrCombatManager ? vrCombatManager.getPlayerSpeedMultiplier() : 1.0,
          );
          playerController.update(dt, input, tpsCamera.getYaw());
          playerController.getPosition(playerPos);
        }
        if (
          vrCombatManager?.update(
            dt,
            vrStatusNow.phase,
            vrStatusNow.accessMode,
          )
        ) {
          modeOrPromptChanged = true;
        }
        if (playerController) {
          playerController.getPosition(playerPos);
        }
        focusPos.copy(playerPos);
        tpsCamera.update(dt, playerPos, 0);
        // PR #9: 高いビル街（第2章電脳竹芝などモノリス保有 VR ステージ）限定でカメラ壁めり込み自動回避
        const vrArenaDefForCam = getStageArenaDefinition(vrActiveStageId);
        if (vrArenaDefForCam.monoliths.length > 0) {
          const anchorX = playerPos.x;
          const anchorY = playerPos.y + 1.42;
          const anchorZ = playerPos.z;
          const camDx = camera.position.x - anchorX;
          const camDy = camera.position.y - anchorY;
          const camDz = camera.position.z - anchorZ;
          const idealHorizDist = Math.hypot(camDx, camDz);
          const camAvoid = computeSafeVrCameraDistance2D({
            playerX: anchorX,
            playerZ: anchorZ,
            idealCamX: camera.position.x,
            idealCamZ: camera.position.z,
            monoliths: vrArenaDefForCam.monoliths,
          });
          if (vrCamSafeDistBlend < 0) {
            vrCamSafeDistBlend = camAvoid.safeDistanceM;
          } else if (camAvoid.safeDistanceM < vrCamSafeDistBlend) {
            if (
              camAvoid.obstructed &&
              vrCamSafeDistBlend > camAvoid.safeDistanceM + 0.15
            ) {
              // めり込み防止のため即座に安全位置手前へ寄せる
              vrCamSafeDistBlend = camAvoid.safeDistanceM;
            } else {
              const pullAlpha = Math.min(1, dt * 18.0);
              vrCamSafeDistBlend +=
                (camAvoid.safeDistanceM - vrCamSafeDistBlend) * pullAlpha;
            }
          } else {
            const easeAlpha = Math.min(1, dt * 5.5);
            vrCamSafeDistBlend +=
              (camAvoid.safeDistanceM - vrCamSafeDistBlend) * easeAlpha;
          }
          const minBound = Math.min(camAvoid.safeDistanceM, idealHorizDist);
          if (vrCamSafeDistBlend < minBound) {
            vrCamSafeDistBlend = minBound;
          } else if (vrCamSafeDistBlend > idealHorizDist) {
            vrCamSafeDistBlend = idealHorizDist;
          }
          if (
            idealHorizDist > 1e-4 &&
            vrCamSafeDistBlend < idealHorizDist - 1e-3
          ) {
            const ratio = vrCamSafeDistBlend / idealHorizDist;
            camera.position.set(
              anchorX + camDx * ratio,
              anchorY + camDy * (0.45 + 0.55 * ratio),
              anchorZ + camDz * ratio,
            );
            camera.lookAt(anchorX, anchorY, anchorZ);
          }
        } else {
          vrCamSafeDistBlend = -1;
        }
        if (playerController) {
          const landingSpeed = playerController.consumeLandingSpeed();
          if (landingSpeed > 0) {
            soundManager.playLanding(landingSpeed);
          }
          const footSpeed = playerController.getHorizontalSpeed();
          const isRunningNow = playerController.getLocomotionState() === 'run';
          soundManager.updateFootsteps(
            dt,
            playerController.getIsGrounded(),
            footSpeed,
            isRunningNow,
            false,
            false,
          );
        }
        const termCheck = vrStageEnv.isPlayerNearTerminal(
          playerPos.x,
          playerPos.z,
        );
        if (vrCombatManager) {
          vrSessionManager.syncCombatElapsedMs(
            vrCombatManager.getHudSnapshot().missionTimeMs,
          );
        }
        if (
          vrSessionManager.updateStageTick(
            0,
            termCheck.near,
            termCheck.distM,
          )
        ) {
          modeOrPromptChanged = true;
        }
        if (input.interactPressed && termCheck.near) {
          if (vrSessionManager.activateStageTerminal()) {
            modeOrPromptChanged = true;
          }
        }
      }

      if (!vrCanControl && vrCombatManager) {
        if (
          vrCombatManager.update(
            dt,
            vrStatusNow.phase,
            vrStatusNow.accessMode,
          )
        ) {
          modeOrPromptChanged = true;
        }
      }

      vrStageEnv.update(dt, camera);
    } else {
    // PHASE 6-BAYSIDE-LIFE1 / FIX-ISLAND1a: 竹芝・島会話中に移動入力したら即座にスムーズ閉鎖（操作ロック完全防止）
    if (
      (activeWorldArea === 'takeshiba' || activeWorldArea === 'island') &&
      npcDialogueSession.isActive() &&
      now - npcDialogueOpenedAtMs > 380 &&
      Math.hypot(input.moveX, input.moveY) > 0.35
    ) {
      closeNpcDialogueInternal(false);
      modeOrPromptChanged = true;
    }

    if (islandFishingFoodBuff) {
      islandFishingFoodBuff.remainingSec -= dt;
      if (islandFishingFoodBuff.remainingSec <= 0) {
        islandFishingFoodBuff = null;
        modeOrPromptChanged = true;
      }
    }

    if (kuroshioNewsTickerTimerSec > 0) {
      kuroshioNewsTickerTimerSec -= dt;
      if (kuroshioNewsTickerTimerSec <= 0) {
        kuroshioNewsTickerTimerSec = 0;
        kuroshioNewsTickerText = null;
        modeOrPromptChanged = true;
      }
    }

    const isHomeUiBlocking =
      homeGarageSystem.isModalOpen() ||
      homeGarageSystem.isRestFadeActive() ||
      homeGarageSystem.isShowerActive() ||
      missionLoopSystem.isModalOpen() ||
      bankSystem.isModalOpen() ||
      konbiniShopSystem.isModalOpen() ||
      npcDialogueSession.isActive() ||
      activeWorldLinkNpcId !== null ||
      trainTransitSystem.isTicketModalOpen() ||
      trainTransitSystem.isInTransit() ||
      baysideCruiseSystem.isTicketModalOpen() ||
      islandTreasureBookOpen ||
      islandDiscoveryCard !== null ||
      kuroshioNotebookOpen ||
      kuroshioPuzzleOpen ||
      kuroshioUnlockCinematicActive ||
      kuroshioNewspaperOpen ||
      kuroshioTvNewsOpen ||
      kuroshioEventModal !== null ||
      islandWatercraftMenuOpen ||
      islandWatercraftResult !== null ||
      islandWatercraftSharkGameOver !== null ||
      islandWatercraftSim.sharkAttackPhase !== 'none' ||
      islandFishingModalTab !== 'none' ||
      Boolean(vrSessionManager?.isUiBlockingCity()) ||
      fullMapOpen;
    if (isHomeUiBlocking) {
      input.moveX = 0;
      input.moveY = 0;
      input.sprint = false;
      input.jumpPressed = false;
      input.interactPressed = false;
      input.streetInteractPressed = false;
      input.playgroundInteractPressed = false;
      input.playgroundActionPressed = false;
      input.playgroundActionHeld = false;
      input.vehicleSteer = 0;
      input.vehicleThrottle = 0;
      input.vehicleBrake = 0;
      input.vehicleHandbrake = false;
      input.lookDeltaX = 0;
      input.lookDeltaY = 0;
      input.zoomDelta = 0;
    }

    const isBaysideCruisingNow =
      (activeWorldArea === 'takeshiba' || activeWorldArea === 'island') &&
      baysideCruiseSystem.isCruiseActive();
    if (isBaysideCruisingNow) {
      baysideCruiseSystem.applyLookDelta(input.lookDeltaX, input.lookDeltaY);
      baysideCruiseSystem.applyZoomDelta(input.zoomDelta);
    } else if (!islandBinocularsActive && !islandWatercraftSim.active) {
      tpsCamera.applyLookDelta(input.lookDeltaX, input.lookDeltaY);
      tpsCamera.applyZoomDelta(input.zoomDelta);
    }

    if (activeWorldArea === 'takeshiba') {
      // PHASE 6-TRAIN1a / 6-BAYSIDE2 / 6-BAYSIDE-LIFE1: 竹芝エリア滞在中は既存市街地のNPC・車両・街具更新を全停止し60FPSを維持
      enforceTakeshibaCityHidden();
      if (canEnterVehicle || canExitVehicle || nearbyVehicle !== null) {
        canEnterVehicle = false;
        canExitVehicle = false;
        nearbyVehicle = null;
        modeOrPromptChanged = true;
      }
      vehicleAudioFrame.isDriving = false;
      vehicleAudioFrame.speedKmh = 0;
      vehicleAudioFrame.throttle = 0;
      vehicleAudioFrame.brake = 0;
      vehicleAudioFrame.handbrake = false;
      vehicleAudioFrame.isReversing = false;
      soundManager.updateVehicleAudio(vehicleAudioFrame);

      if (baysideCruiseSystem.isCruiseActive()) {
        // クルーズ中は徒歩移動・着座・会話・足音を停止し、東京湾周遊＆イベント＆専用カメラ・波音のみ更新
        if (streetLifeSystem.isSittingOnBench()) {
          streetLifeSystem.exitBench();
        }
        if (npcDialogueSession.isActive()) {
          closeNpcDialogueInternal(false);
        }
        nearbyTakeshibaNpcScratch.found = false;
        nearbyTakeshibaNpcScratch.npcId = '';
        nearbyTakeshibaNpcScratch.distanceMeters = Infinity;
        soundManager.updateFootsteps(0, false, 0, false);

        // Space / E / F キーでもクルーズ中の「📸 しゃしんをとる！」を発火可能
        if (
          (input.jumpPressed || input.interactPressed) &&
          baysideCruiseSystem.isPhotoAvailable()
        ) {
          const photoRes = baysideCruiseSystem.captureCruisePhoto();
          if (photoRes.captured) {
            soundManager.playCameraShutter();
            modeOrPromptChanged = true;
          }
        }

        if (
          baysideCruiseSystem.update(dt, now, true, false, playerPos.x, playerPos.z, {
            onCruiseFinished: () => {
              finishBaysideCruiseAndDisembark(true, true);
            },
          })
        ) {
          modeOrPromptChanged = true;
        }
        const stillCruising = baysideCruiseSystem.isCruiseActive();
        takeshibaArea?.updateArea(
          dt,
          stillCruising,
          baysideCruiseSystem.getProgress01(),
          undefined,
          undefined,
          stillCruising ? baysideCruiseSystem.getActiveCourseId() : null,
          cruiseEventAudioHooks,
        );
        if (stillCruising && takeshibaArea) {
          takeshibaArea.getHeroCruiseShipPose(cruiseShipPosScratch);
          focusPos.copy(cruiseShipPosScratch);
          if (
            takeshibaArea.computeCruiseCamera(
              baysideCruiseSystem.getCameraMode(),
              baysideCruiseSystem.getLookYawOffset(),
              baysideCruiseSystem.getLookPitchOffset(),
              baysideCruiseSystem.getOverviewDistance(),
              cruiseCamPosScratch,
              cruiseCamLookScratch,
            )
          ) {
            camera.position.copy(cruiseCamPosScratch);
            camera.lookAt(cruiseCamLookScratch);
          }
          soundManager.updateBayCruiseAudio(
            dt,
            true,
            true,
            takeshibaArea.getCruiseSpeed01(),
            timeOfDayController?.getNightFactor() ?? 0,
          );
        } else {
          soundManager.updateBayCruiseAudio(
            dt,
            false,
            true,
            0,
            timeOfDayController?.getNightFactor() ?? 0,
          );
        }
      } else {
        soundManager.updateBayCruiseAudio(
          dt,
          false,
          true,
          0,
          timeOfDayController?.getNightFactor() ?? 0,
        );
        let takeshibaInputConsumed = false;

        // 6-BAYSIDE-LIFE1: 竹芝ベンチ／テラス席イス着座中の起立処理
        if (controlMode === 'foot' && streetLifeSystem.isSittingOnBench()) {
          if (
            Math.hypot(input.moveX, input.moveY) > 0.16 ||
            input.jumpPressed ||
            input.interactPressed ||
            input.streetInteractPressed
          ) {
            standUpFromBench();
            takeshibaInputConsumed = true;
            modeOrPromptChanged = true;
          }
        }

        // 6-BAYSIDE-LIFE1: 竹芝ベンチ／テラス席の専用タッチボタン（「🪑 すわる」）
        if (
          !takeshibaInputConsumed &&
          input.streetInteractPressed &&
          controlMode === 'foot' &&
          !isHomeUiBlocking
        ) {
          if (handleStreetLifeAction()) {
            modeOrPromptChanged = true;
          }
          takeshibaInputConsumed = true;
        }

        // 6-BAYSIDE-LIFE1 / 6-ISLAND3d: E/F キー統合インタラクト（遊覧船 > 駅 > 記念ボード > 近い方の座席／NPC会話）
        const tkBoardNear = findNearbyWorldKuroshioBoard(
          'takeshiba',
          kuroshioMysterySave.stage,
          playerPos.x,
          playerPos.z,
        );
        if (
          kuroshioNearbyKind !== tkBoardNear.kind ||
          kuroshioNearbyLabel !== tkBoardNear.label
        ) {
          kuroshioNearbyKind = tkBoardNear.kind;
          kuroshioNearbyLabel = tkBoardNear.label;
          kuroshioNearbyVerb = tkBoardNear.verb;
          modeOrPromptChanged = true;
        }
        if (!takeshibaInputConsumed && input.interactPressed && playerController) {
          if (
            vrSessionManager &&
            vrSessionManager.getStatusSnapshot().nearbyReception &&
            vrSessionManager.openLobby()
          ) {
            clearKuroshioToast(false);
            modeOrPromptChanged = true;
          } else if (
            baysideCruiseSystem.getNearbyKind() !== 'none' &&
            executeCruiseInteractAction()
          ) {
            modeOrPromptChanged = true;
          } else if (
            trainTransitSystem.getNearbyKind() !== 'none' &&
            executeTrainInteractAction()
          ) {
            modeOrPromptChanged = true;
          } else if (
            kuroshioNearbyKind === 'takeshiba_board' &&
            interactNearbyKuroshioObjectInternal()
          ) {
            modeOrPromptChanged = true;
          } else {
            const hasSeatPrompt = streetLifeSystem.getPromptKind() === 'bench';
            const hasTalkPrompt = nearbyTakeshibaNpcScratch.found;
            if (hasSeatPrompt && hasTalkPrompt) {
              if (
                streetLifeSystem.getPromptDistanceMeters() <=
                nearbyTakeshibaNpcScratch.distanceMeters
              ) {
                if (handleStreetLifeAction()) modeOrPromptChanged = true;
              } else if (startNpcDialogueWithNearby()) {
                modeOrPromptChanged = true;
              }
            } else if (hasSeatPrompt) {
              if (handleStreetLifeAction()) modeOrPromptChanged = true;
            } else if (hasTalkPrompt) {
              if (startNpcDialogueWithNearby()) modeOrPromptChanged = true;
            }
          }
        }

        const activeCw = getActiveCollisionWorld();
        if (playerController && streetLifeSystem.isSittingOnBench()) {
          playerController.updateBenchSit(dt);
          playerController.getPosition(playerPos);
          focusPos.copy(playerPos);
          const seat = streetLifeSystem.getActiveBench();
          if (seat) {
            const benchGy = activeCw.getGroundHeight(seat.benchX, seat.benchZ);
            benchPosScratch.set(seat.benchX, benchGy, seat.benchZ);
            tpsCamera.updateBenchScenic(
              dt,
              benchPosScratch,
              seat.facingYaw,
              benchGy,
              streetLifeSystem.getBenchElapsedSec(),
            );
          }
          soundManager.updateFootsteps(dt, false, 0, false);
        } else {
          if (playerController) {
            playerController.setSpeedMultiplier(
              Math.max(
                streetLifeSystem.getPlayerSpeedMultiplier(),
                konbiniShopSystem.getPlayerSpeedMultiplier(),
                homeGarageSystem.getPlayerSpeedMultiplier(),
                islandFishingFoodBuff?.dashSpeedMultiplier ?? 1.0,
              ),
            );
            playerController.update(dt, input, tpsCamera.getYaw());
            playerController.getPosition(playerPos);
          }
          focusPos.copy(playerPos);
          const groundY = activeCw.getGroundHeightAtY(
            playerPos.x,
            playerPos.z,
            playerPos.y,
          );
          tpsCamera.update(dt, playerPos, groundY);
          if (playerController) {
            const landingSpeed = playerController.consumeLandingSpeed();
            if (landingSpeed > 0) {
              soundManager.playLanding(landingSpeed);
            }
            const footSpeed = playerController.getHorizontalSpeed();
            const isRunningNow = playerController.getLocomotionState() === 'run';
            soundManager.updateFootsteps(
              dt,
              playerController.getIsGrounded(),
              footSpeed,
              isRunningNow,
              false,
              false,
            );
          }
        }

        // PHASE 6-BAYSIDE1 / 6-BAYSIDE2 / 6-BAYSIDE-LIFE1: 観覧車・波・湯気・船・灯台・観光客14名＆店員5名・カモメを更新
        takeshibaArea?.updateArea(dt, false, 0, playerPos.x, playerPos.z);

        const canTakeshibaFootInteract =
          controlMode === 'foot' &&
          playerController !== null &&
          !isHomeUiBlocking &&
          !streetLifeSystem.isSittingOnBench();

        // PHASE 7-ZF1: ZERO FRONTIER ARENA 受付近接検知 ＆ カッチョ接近トーク（22m以内）
        if (
          vrSessionManager?.updateNearbyReception(
            canTakeshibaFootInteract,
            playerPos.x,
            playerPos.z,
          )
        ) {
          modeOrPromptChanged = true;
        }
        if (
          buddyManager &&
          !isHomeUiBlocking &&
          Math.hypot(
            playerPos.x - VR_ARENA_PLACEMENT.buddyReaction.centerX,
            playerPos.z - VR_ARENA_PLACEMENT.buddyReaction.centerZ,
          ) <= VR_ARENA_PLACEMENT.buddyReaction.radiusM
        ) {
          if (buddyManager.notifyVrArenaApproached()) {
            modeOrPromptChanged = true;
          }
        }

        // 竹芝エリア全ベンチ・テラス席イス着座プロンプト更新
        const takeshibaSeatTick = streetLifeSystem.updateTakeshiba(
          dt,
          controlMode === 'foot' && playerController !== null && !isHomeUiBlocking,
          playerPos.x,
          playerPos.z,
        );
        if (takeshibaSeatTick.stateChanged) {
          modeOrPromptChanged = true;
        }

        // 竹芝エリア全 NPC（店員 5 名・観光客 14 名・VRスタッフ/見物客）近接会話検知
        if (canTakeshibaFootInteract && takeshibaArea) {
          takeshibaArea.findNearestTalkableNpc(
            playerPos.x,
            playerPos.z,
            nearbyTakeshibaNpcScratch,
          );
        } else {
          nearbyTakeshibaNpcScratch.found = false;
          nearbyTakeshibaNpcScratch.npcId = '';
          nearbyTakeshibaNpcScratch.distanceMeters = Infinity;
        }
        const curTakeshibaTalkNpcId = nearbyTakeshibaNpcScratch.found
          ? nearbyTakeshibaNpcScratch.npcId
          : null;
        if (curTakeshibaTalkNpcId !== lastNearbyTalkNpcId) {
          lastNearbyTalkNpcId = curTakeshibaTalkNpcId;
          modeOrPromptChanged = true;
        }

        if (
          baysideCruiseSystem.update(
            dt,
            now,
            true,
            canTakeshibaFootInteract,
            playerPos.x,
            playerPos.z,
            {
              onCruiseFinished: () => {
                finishBaysideCruiseAndDisembark(true);
              },
            },
          )
        ) {
          modeOrPromptChanged = true;
        }
        const takeshibaStationRuntime = takeshibaArea?.updateStation(
          dt,
          now,
          playerPos.x,
          playerPos.y,
          playerPos.z,
          trainTransitSystem.getCurrentDirectionTicketCount() > 0,
          canTakeshibaFootInteract,
          stationUpdateCallbacks,
        );
        if (trainTransitSystem.isDepartingPhase() && takeshibaArea) {
          takeshibaArea.getTrainWorldCenter(trainCameraFocusScratch);
          camera.lookAt(trainCameraFocusScratch);
        }
        if (
          trainTransitSystem.update(
            dt,
            now,
            canTakeshibaFootInteract,
            playerPos.x,
            playerPos.y,
            playerPos.z,
            takeshibaArea?.getTicketMachinePos() ?? null,
            takeshibaArea?.getTicketGatePos() ?? null,
            takeshibaArea?.getBoardingPos() ?? null,
            takeshibaStationRuntime?.trainState ?? 'away',
            takeshibaStationRuntime?.isGateOpen ?? false,
            trainTransitCallbacks,
          )
        ) {
          modeOrPromptChanged = true;
        }
      }
    } else if (activeWorldArea === 'island') {
      // PHASE 6-ISLAND1a: しおかぜじま滞在中・往復航路中は都市/竹芝の更新を全停止し60FPSを維持
      enforceTakeshibaCityHidden();
      const kuroshioAct3ReadyNow = kuroshioMysterySave.stage === 'act3_ready';
      const isNightModeNow = (timeOfDayController?.getMode() ?? 'day') === 'night';
      if (canEnterVehicle || canExitVehicle || nearbyVehicle !== null) {
        canEnterVehicle = false;
        canExitVehicle = false;
        nearbyVehicle = null;
        modeOrPromptChanged = true;
      }
      vehicleAudioFrame.isDriving = false;
      vehicleAudioFrame.speedKmh = 0;
      vehicleAudioFrame.throttle = 0;
      vehicleAudioFrame.brake = 0;
      vehicleAudioFrame.handbrake = false;
      vehicleAudioFrame.isReversing = false;
      soundManager.updateVehicleAudio(vehicleAudioFrame);

      const voyageDir = baysideCruiseSystem.getActiveVoyageDirection();
      if (baysideCruiseSystem.isCruiseActive() && voyageDir !== 'none') {
        if (npcDialogueSession.isActive()) {
          closeNpcDialogueInternal(false);
        }
        nearbyIslandNpcScratch.found = false;
        nearbyIslandNpcScratch.npcId = '';
        nearbyIslandNpcScratch.distanceMeters = Infinity;
        soundManager.updateFootsteps(0, false, 0, false);
        if (
          baysideCruiseSystem.updateForIsland(
            dt,
            now,
            false,
            playerPos.x,
            playerPos.z,
            {
              onCruiseFinished: () => {
                finishIslandVoyage(
                  voyageDir === 'to_island' ? 'island' : 'takeshiba',
                  true,
                );
              },
            },
          )
        ) {
          modeOrPromptChanged = true;
        }
        const stillVoyaging = baysideCruiseSystem.isCruiseActive();
        islandArea?.updateArea(
          dt,
          stillVoyaging ? voyageDir : 'none',
          baysideCruiseSystem.getProgress01(),
        );
        if (stillVoyaging && islandArea) {
          islandArea.getShipPose(cruiseShipPosScratch);
          focusPos.copy(cruiseShipPosScratch);
          if (
            islandArea.computeVoyageCamera(
              baysideCruiseSystem.getCameraMode(),
              baysideCruiseSystem.getLookYawOffset(),
              baysideCruiseSystem.getLookPitchOffset(),
              baysideCruiseSystem.getOverviewDistance(),
              cruiseCamPosScratch,
              cruiseCamLookScratch,
            )
          ) {
            camera.position.copy(cruiseCamPosScratch);
            camera.lookAt(cruiseCamLookScratch);
          }
          soundManager.stopIslandAmbientAudio();
          soundManager.updateBayCruiseAudio(
            dt,
            true,
            true,
            0.85,
            timeOfDayController?.getNightFactor() ?? 0,
          );
        }
      } else {
        soundManager.updateBayCruiseAudio(0, false, false, 0, 0);
        const activeCw = getActiveCollisionWorld();
        const nightFactorNow = timeOfDayController?.getNightFactor() ?? 0;
        const seaPassivesNow = getKuroshioSeaMasterPassives(
          kuroshioMysterySave.compassUnlocked,
          kuroshioMysterySave.watercraftGoldSkin,
        );
        const prevNaburaActive = islandFishingNabura.active;
        const prevNaburaSpot = islandFishingNabura.spotId;
        stepNaburaState(islandFishingNabura, dt, Math.random, {
          cooldownMultiplier: seaPassivesNow.naburaCooldownMultiplier,
          activeDurationMultiplier: seaPassivesNow.naburaDurationMultiplier,
        });
        if (
          prevNaburaActive !== islandFishingNabura.active ||
          prevNaburaSpot !== islandFishingNabura.spotId
        ) {
          modeOrPromptChanged = true;
        }

        if (kuroshioUnlockCinematicActive) {
          // PHASE 6-ISLAND3c: 真の宝物庫 開錠シネマティック（約4.2秒・操作ロック・専用カメラ・SE同期）
          soundManager.updateFootsteps(0, false, 0, false);
          soundManager.stopWatercraftAudio();
          kuroshioUnlockCinematicElapsedSec += dt;
          if (!kuroshioCinematicCueLocks && kuroshioUnlockCinematicElapsedSec >= 0.05) {
            kuroshioCinematicCueLocks = true;
            soundManager.playKuroshioVaultUnlockSe('locks');
          }
          if (!kuroshioCinematicCueDoors && kuroshioUnlockCinematicElapsedSec >= 0.6) {
            kuroshioCinematicCueDoors = true;
            soundManager.playKuroshioVaultUnlockSe('doors');
          }
          if (!kuroshioCinematicCueFanfare && kuroshioUnlockCinematicElapsedSec >= 1.25) {
            kuroshioCinematicCueFanfare = true;
            soundManager.playKuroshioVaultUnlockSe('fanfare');
          }
          islandArea?.updateArea(dt, 'none', 0, playerPos.x, playerPos.z);
          if (
            islandArea?.computeKuroshioUnlockCamera(
              kuroshioCamPosScratch,
              kuroshioCamLookScratch,
            )
          ) {
            camera.position.copy(kuroshioCamPosScratch);
            camera.lookAt(kuroshioCamLookScratch);
            focusPos.copy(kuroshioCamLookScratch);
          }
          soundManager.updateIslandAmbientAudio(
            dt,
            true,
            playerPos.x,
            playerPos.z,
            0,
            nightFactorNow,
          );
          if (kuroshioUnlockCinematicElapsedSec >= 4.2) {
            kuroshioUnlockCinematicActive = false;
            kuroshioUnlockCinematicElapsedSec = 0;
            if (playerController) {
              playerController.getPosition(playerPos);
              focusPos.copy(playerPos);
              tpsCamera.snapToTarget(playerPos, playerController.getYaw(), playerPos.y);
            }
            kuroshioPendingTickerAfterNewspaper = true;
            openKuroshioCaptainWillInternal(true);
            modeOrPromptChanged = true;
          }
        } else if (islandBinocularsActive) {
          // PHASE 6-ISLAND1b: しおかぜ灯台 双眼鏡ライブビュー（ドラッグ＋キーボード/矢印パン・実時間サメ認識）
          const panScale = getBinocularPanScale(islandBinocularsZoom);
          const keyPanSpeed = 1.15 * panScale;
          if (Math.hypot(input.moveX, input.moveY) > 0.05) {
            islandBinocularsYaw = wrapBinocularYaw(
              islandBinocularsYaw - input.moveX * keyPanSpeed * dt,
            );
            islandBinocularsPitch = clampBinocularPitch(
              islandBinocularsPitch + input.moveY * keyPanSpeed * 0.72 * dt,
            );
          }
          if (
            Math.abs(input.lookDeltaX) > 1e-4 ||
            Math.abs(input.lookDeltaY) > 1e-4
          ) {
            islandBinocularsYaw = wrapBinocularYaw(
              islandBinocularsYaw - input.lookDeltaX * 0.0045 * panScale,
            );
            islandBinocularsPitch = clampBinocularPitch(
              islandBinocularsPitch - input.lookDeltaY * 0.0038 * panScale,
            );
          }
          // FIX-NPC1-POLISH: 展望デッキ歩行面コライダー (8.26m) 登録に伴う deckOffsetY 二重加算を防止し、3D双眼鏡本体と同一の sampleIslandGroundY + deckOffsetY へ一致
          const binoDeckY = sampleIslandGroundY(
            ISLAND_BINOCULARS_SPEC.x,
            ISLAND_BINOCULARS_SPEC.z,
          );
          computeBinocularCameraPosition(
            ISLAND_BINOCULARS_SPEC.x,
            ISLAND_BINOCULARS_SPEC.z,
            binoDeckY,
            ISLAND_BINOCULARS_SPEC.deckOffsetY,
            ISLAND_BINOCULARS_SPEC.eyeHeightOffset,
            islandBinocularsYaw,
            islandBinoCamPosScratch,
          );
          const cosP = Math.cos(islandBinocularsPitch);
          const fx = -Math.sin(islandBinocularsYaw) * cosP;
          const fy = Math.sin(islandBinocularsPitch);
          const fz = -Math.cos(islandBinocularsYaw) * cosP;
          islandBinoLookScratch.set(
            islandBinoCamPosScratch.x + fx * 60.0,
            islandBinoCamPosScratch.y + fy * 60.0,
            islandBinoCamPosScratch.z + fz * 60.0,
          );
          camera.position.copy(islandBinoCamPosScratch);
          camera.lookAt(islandBinoLookScratch);
          focusPos.copy(islandBinoCamPosScratch);

          islandArea?.setBinocularsHeadAim(
            islandBinocularsYaw,
            islandBinocularsPitch,
          );
          islandArea?.setSharkWatercraftContext(false, 0, 0, 0, 0, false);
          islandArea?.updateArea(dt, 'none', 0, playerPos.x, playerPos.z);
          islandArea?.syncWatercraftVisuals(dt, islandWatercraftSim, camera.quaternion);
          islandArea?.syncFishingVisuals(
            dt,
            islandFishingSim,
            islandFishingNabura,
            playerPos,
            playerController?.getYaw() ?? 0,
            camera.quaternion,
            kuroshioAct3ReadyNow,
            isNightModeNow,
          );
          islandArea?.setTreasureSparkleTarget(null);
          soundManager.updateFootsteps(0, false, 0, false);
          soundManager.stopWatercraftAudio();
          soundManager.updateIslandAmbientAudio(
            dt,
            true,
            ISLAND_BINOCULARS_SPEC.x,
            ISLAND_BINOCULARS_SPEC.z,
            binoDeckY,
            nightFactorNow,
          );

          const hasShark =
            islandArea?.getSharkWorldPosition(islandSharkPosScratch) ?? false;
          const nextLm = detectBinocularLandmark(
            islandBinoCamPosScratch.x,
            islandBinoCamPosScratch.y,
            islandBinoCamPosScratch.z,
            islandBinocularsYaw,
            islandBinocularsPitch,
            islandBinocularsZoom,
            hasShark ? islandSharkPosScratch : null,
          );
          const prevLmId = islandBinocularsLandmark?.id ?? null;
          const nextLmId = nextLm?.id ?? null;
          islandBinocularsLandmark = nextLm;

          // PHASE 6-ISLAND3a: 第2幕 沖合真鍮暗号プレート 4x ロックオン解読
          const prevLockMode = kuroshioBinoLockSnap.mode;
          const prevLockPct = Math.round(kuroshioBinoLockSnap.progress01 * 100);
          const lockRes = evaluateKuroshioBinocularsLockOn({
            stage: kuroshioMysterySave.stage,
            camX: islandBinoCamPosScratch.x,
            camY: islandBinoCamPosScratch.y,
            camZ: islandBinoCamPosScratch.z,
            yawRad: islandBinocularsYaw,
            pitchRad: islandBinocularsPitch,
            zoom: islandBinocularsZoom,
            dtSec: dt,
            prevHoldSec: kuroshioBinoHoldSec,
          });
          kuroshioBinoHoldSec = lockRes.holdSec;
          kuroshioBinoLockSnap = {
            mode: lockRes.mode,
            progress01: lockRes.progress01,
            badgeLabel: lockRes.badgeLabel,
            message: lockRes.message,
            subMessage: lockRes.subMessage,
          };
          if (lockRes.mode === 'locking' && lockRes.progress01 > 0.04) {
            kuroshioBinoTickCooldownSec -= dt;
            if (kuroshioBinoTickCooldownSec <= 0) {
              kuroshioBinoTickCooldownSec = 0.28;
              soundManager.playKuroshioBinocularLockTick(lockRes.progress01);
            }
          } else {
            kuroshioBinoTickCooldownSec = 0;
          }
          if (lockRes.mode === 'decoded_now') {
            const done = completeKuroshioAct2Binoculars(kuroshioMysterySave);
            kuroshioMysterySave = done.nextState;
            if (done.completedNow) {
              persistKuroshioSaveImmediate();
              syncKuroshioVisualsState();
              soundManager.playKuroshioDiscoverySe('act2_decode');
              buddyManager?.notifyMysteryProgress(kuroshioMysterySave.stage, false);
              showKuroshioToast(
                '🗼 れきし だんぺん ②『灯台』を てちょう に きろく！',
                4.5,
              );
              exitIslandBinocularsInternal(false);
              kuroshioEventModal = {
                kind: 'act2_decoded',
                badge: '✨ だい2まく クリア！',
                title: 'れきし だんぺん ②『灯台（とうだい）』を てに いれた！',
                subtitle: 'おきあい の しんちゅう プレート が かたりだした しょだい とうだいもり の ひみつ',
                bodyLines: [
                  '「わたし は くろしおごう に すくわれた むら の しょうねん だ。」',
                  '「あらし の よる の 真実 を けっして わすれぬ よう、さいご の かぎ の ボトル は、さかな が むれる『ナブラ』か しずかな『よる の いりえ』へ たくした――」',
                  'だい2まく クリア！ つぎ の ぶたい は うみづり！ 『よる の かいぞく の いりえ いわば』か『さかな が はねる ナブラ』へ なげて、くろしおごう の ふういんボトル を つりあげよう！',
                ],
                cipherTitle: 'つぎ の てがかり：だい3まく（うみ の しれん）',
                cipherLines: [
                  'かいぞく の いりえ の おく の ふういん せきひ に、2つ目 の もんしょう『灯台』が ともったよ！',
                  'つりぐや の てんちょう に はなしかけると、ふういんボトル の ヒント も きけるよ！',
                ],
                fragmentId: 'todai',
                openNotebookHint: true,
              };
            }
            modeOrPromptChanged = true;
          } else if (
            prevLockMode !== lockRes.mode ||
            prevLockPct !== Math.round(lockRes.progress01 * 100) ||
            prevLmId !== nextLmId ||
            Math.abs(input.moveX) > 0.05 ||
            Math.abs(input.moveY) > 0.05 ||
            Math.abs(input.lookDeltaX) > 1e-4 ||
            Math.abs(input.lookDeltaY) > 1e-4
          ) {
            modeOrPromptChanged = true;
          }
          if (
            islandNearbyTreasureId !== null ||
            islandNearbyBinoculars ||
            islandNearbyWatercraftDock ||
            kuroshioNearbyKind !== 'none'
          ) {
            islandNearbyTreasureId = null;
            islandNearbyTreasureName = '';
            islandNearbyTreasureVerb = '';
            islandNearbyBinoculars = false;
            islandNearbyWatercraftDock = false;
            kuroshioNearbyKind = 'none';
            kuroshioNearbyLabel = '';
            kuroshioNearbyVerb = '';
            modeOrPromptChanged = true;
          }
        } else if (islandWatercraftSim.active) {
          // PHASE 6-ISLAND2a / FIX-ISLAND2a-POLISH / PHASE 6-ISLAND3b: 水上バイク操縦＆3コース海上リングチャレンジ＆サメ3段階脅威・紅い封印海標
          const activeCourseNow = WATERCRAFT_COURSES[islandWatercraftSim.mode];
          const act4FreeRide = isKuroshioAct4BuoysActive(
            kuroshioMysterySave.stage,
            islandWatercraftSim.mode,
            activeCourseNow.isChallenge,
          );
          const watercraftModalPaused =
            kuroshioEventModal !== null ||
            kuroshioNotebookOpen ||
            kuroshioPuzzleOpen ||
            kuroshioUnlockCinematicActive ||
            kuroshioNewspaperOpen ||
            kuroshioTvNewsOpen ||
            islandWatercraftMenuOpen ||
            islandWatercraftResult !== null;
          if (watercraftModalPaused) {
            if (islandWatercraftSim.sharkAttackPhase === 'none') {
              islandWatercraftSim.sharkGraceSec = Math.max(
                islandWatercraftSim.sharkGraceSec,
                2.5,
              );
              const damp = Math.exp(-3.0 * dt);
              islandWatercraftSim.vx *= damp;
              islandWatercraftSim.vz *= damp;
              islandWatercraftSim.isBoosting = false;
            }
          } else if (kuroshioSharkSurgeTimerSec > 0) {
            kuroshioSharkSurgeTimerSec = Math.max(
              0,
              kuroshioSharkSurgeTimerSec - dt,
            );
          }
          const allowSharkStalk =
            !watercraftModalPaused &&
            !islandWatercraftSim.finished &&
            islandWatercraftSim.sharkGraceSec <= 0 &&
            islandWatercraftSim.sharkAttackPhase === 'none';
          const sharkAlertLevel =
            act4FreeRide && !watercraftModalPaused
              ? kuroshioMysterySave.clearedBuoyIds.length
              : 0;
          const sharkSurgeSec =
            act4FreeRide && !watercraftModalPaused
              ? kuroshioSharkSurgeTimerSec
              : 0;
          islandArea?.setSharkWatercraftContext(
            true,
            islandWatercraftSim.x,
            islandWatercraftSim.z,
            islandWatercraftSim.vx,
            islandWatercraftSim.vz,
            allowSharkStalk,
            sharkAlertLevel,
            sharkSurgeSec,
          );
          islandArea?.updateArea(
            dt,
            'none',
            0,
            islandWatercraftSim.x,
            islandWatercraftSim.z,
          );
          const hasShark =
            islandArea?.getSharkWorldPosition(islandSharkPosScratch) ?? false;
          const craftInput: WatercraftControlInput = watercraftModalPaused
            ? {
                steer: 0,
                throttle: 0,
                brake: 0,
                driftAssist: false,
                boost: false,
              }
            : {
                steer: input.vehicleSteer,
                throttle: input.vehicleThrottle,
                brake: input.vehicleBrake,
                driftAssist: input.vehicleHandbrake,
                boost: input.sprint,
              };
          const oceanTime = islandArea?.getOceanElapsedSec() ?? 0;
          const ev = stepWatercraftSimulation(
            islandWatercraftSim,
            craftInput,
            dt,
            oceanTime,
            hasShark ? islandSharkPosScratch : null,
            islandWatercraftEventsScratch,
            {
              boostRegenMultiplier: seaPassivesNow.boostRegenMultiplier,
              speedMultiplier: seaPassivesNow.watercraftSpeedMultiplier,
              jumpMultiplier: seaPassivesNow.watercraftJumpMultiplier,
            },
          );

          if (ev.boostStarted) {
            soundManager.playWatercraftBoostIgnite();
            islandArea?.triggerWatercraftSplash(0.95);
            modeOrPromptChanged = true;
          }
          if (ev.jumpTakeoff) {
            soundManager.playWatercraftJumpTakeoff(ev.jumpTakeoffBoosted);
            islandArea?.triggerWatercraftSplash(ev.jumpTakeoffBoosted ? 1.15 : 0.8);
            modeOrPromptChanged = true;
          }
          if (ev.jumpLanded) {
            soundManager.playWatercraftJumpLand(ev.jumpLandImpactIntensity);
            islandArea?.triggerWatercraftLandingSplash(
              islandWatercraftSim.x,
              islandWatercraftSim.z,
              ev.jumpLandImpactIntensity,
            );
            modeOrPromptChanged = true;
          }
          if (ev.airBonusTier !== 'none') {
            soundManager.playWatercraftRingPass(
              ev.airBonusTier === 'super_air'
                ? 8
                : ev.airBonusTier === 'big_jump'
                  ? 5
                  : 2,
            );
            buddyManager?.notifyWatercraftJump(ev.airBonusTier);
            modeOrPromptChanged = true;
          }
          if (ev.rampSideHit && islandWatercraftSim.boundaryToastCooldownSec <= 0) {
            islandWatercraftSim.boundaryToastCooldownSec = 0.9;
            soundManager.playWatercraftHazardHit(false);
            islandArea?.triggerWatercraftSplash(0.6);
          }
          if (ev.ringPassed) {
            soundManager.playWatercraftRingPass(ev.ringCombo);
            islandArea?.triggerWatercraftRingFlash();
            islandArea?.triggerWatercraftSplash(0.7);
            modeOrPromptChanged = true;
          }
          if (ev.buoyHit) {
            soundManager.playWatercraftHazardHit(false);
            islandArea?.triggerWatercraftSplash(1.5);
            baysideCruiseSystem.showToast(
              '🚧 しょうがいブイに せっしょく！',
              'スピードダウン ＆ コンボリセット！',
              'warn',
              2100,
            );
            modeOrPromptChanged = true;
          }
          if (ev.sharkBreachStarted) {
            islandArea?.triggerSharkBreach(
              islandWatercraftSim.x,
              islandWatercraftSim.z,
            );
            if (hasShark) {
              islandArea?.triggerWatercraftWaterColumn(
                islandSharkPosScratch.x,
                islandSharkPosScratch.z,
                1.9,
              );
            }
            soundManager.stopWatercraftAudio();
            soundManager.playWatercraftSharkBreachAttack();
            inputManager.clearAllInputs();
            islandWatercraftSharkWarnPulseTimerSec = 0;
            modeOrPromptChanged = true;
          }
          if (islandArea?.consumeSharkBreachImpact(islandSharkImpactScratch)) {
            islandArea.triggerWatercraftWaterColumn(
              islandSharkImpactScratch.x,
              islandSharkImpactScratch.z,
              2.35,
            );
            islandWatercraftSim.cameraShakeSec = Math.max(
              islandWatercraftSim.cameraShakeSec,
              0.72,
            );
          }
          if (ev.sharkGameOverReady) {
            const activeCourse = WATERCRAFT_COURSES[islandWatercraftSim.mode];
            islandWatercraftSharkGameOver = {
              mode: islandWatercraftSim.mode,
              isChallenge: activeCourse.isChallenge,
              courseTitle: activeCourse.title,
              reason: islandWatercraftSim.sharkAttackReason ?? 'direct_hit',
              passedRings: islandWatercraftSim.currentRingIndex,
              totalRings: islandWatercraftSim.totalRings,
            };
            inputManager.clearAllInputs();
            modeOrPromptChanged = true;
          }
          if (ev.sharkEscaped) {
            soundManager.playWatercraftSharkEscape();
            baysideCruiseSystem.showToast(
              '🦈 サメを ふりきった！',
              'ターボブースト +25% かいふく！',
              'success',
              2400,
            );
            modeOrPromptChanged = true;
          }
          if (ev.outerBoundaryHit && islandWatercraftSim.boundaryToastCooldownSec <= 0) {
            islandWatercraftSim.boundaryToastCooldownSec = 2.8;
            soundManager.playWatercraftHazardHit(false);
            baysideCruiseSystem.showToast(
              '🌊 ここから さきは おきあい エリアがい だよ！',
              'しまの まわりの コースへ もどろう',
              'warn',
              2200,
            );
            modeOrPromptChanged = true;
          } else if (ev.boundaryHit && islandWatercraftSim.boundaryToastCooldownSec <= 0) {
            islandWatercraftSim.boundaryToastCooldownSec = 1.6;
            soundManager.playWatercraftHazardHit(false);
            islandArea?.triggerWatercraftSplash(1.0);
          }

          if (ev.courseFinished && isWatercraftChallengeCourseId(islandWatercraftSim.mode)) {
            const outcome = finalizeWatercraftChallengeRun(
              islandWatercraftSave,
              islandWatercraftSim.mode,
              islandWatercraftSim.elapsedMs,
              islandWatercraftSim.maxCombo,
            );
            islandWatercraftSave = outcome.nextSave;
            islandWatercraftResult = outcome;
            walletSystem.addBonus(outcome.totalRewardYen);
            soundManager.playWatercraftCourseFinish(outcome.rank);
            homeGarageSystem.saveProgressionImmediate(
              timeOfDayController?.getMode() ?? 'day',
              weatherController?.getMode() ?? 'sunny',
              coinSystem.getStatus().totalCollected,
            );
            refreshTitleSaveSummary();
            inputManager.clearAllInputs();
            modeOrPromptChanged = true;
          }

          // PHASE 6-ISLAND3b: 第4幕『紅い封印海標（3基）』フリーライド限定タッチ解除
          if (
            act4FreeRide &&
            !watercraftModalPaused &&
            islandWatercraftSim.sharkAttackPhase === 'none'
          ) {
            const buoyOutcome = evaluateKuroshioBuoyTouch(
              kuroshioMysterySave,
              islandWatercraftSim.x,
              islandWatercraftSim.z,
              true,
            );
            if (buoyOutcome.clearedNow && buoyOutcome.touchedBuoy) {
              kuroshioMysterySave = buoyOutcome.nextState;
              islandWatercraftSim.boostGauge = Math.min(
                100,
                islandWatercraftSim.boostGauge + buoyOutcome.boostGain,
              );
              islandWatercraftSim.cameraShakeSec = Math.max(
                islandWatercraftSim.cameraShakeSec,
                0.32,
              );
              islandArea?.triggerWatercraftWaterColumn(
                buoyOutcome.touchedBuoy.x,
                buoyOutcome.touchedBuoy.z,
                1.85,
              );
              islandArea?.triggerWatercraftSplash(1.35);
              islandArea?.triggerKuroshioBuoyClearFlash(
                buoyOutcome.touchedBuoy.id,
              );
              persistKuroshioSaveImmediate();
              syncKuroshioVisualsState();
              if (buoyOutcome.allClearedNow) {
                kuroshioSharkSurgeTimerSec = 0;
                islandWatercraftSim.sharkGraceSec = Math.max(
                  islandWatercraftSim.sharkGraceSec,
                  4.0,
                );
                islandWatercraftSim.isBoosting = false;
                inputManager.clearAllInputs();
                soundManager.playKuroshioDiscoverySe('act4_complete');
                showKuroshioToast(
                  '⚓ 3つ の 紅い ふういん かいひょう を すべて とっぱ！ れきし だんぺん ④『誓い』を かくとく！',
                  5.0,
                );
                kuroshioEventModal = {
                  kind: 'act4_decoded',
                  badge: '✨ だい4まく クリア！',
                  title: 'れきし だんぺん ④『誓い（ちかい）』を てに いれた！',
                  subtitle:
                    'うみ の まもりぬし の かいいき を こえ、4つ すべて の もんしょう が そろった！',
                  bodyLines: [
                    'しま ぜんたい に ひびきわたる おごそかな かね の ね と ともに、3つ の 紅い ふういん かいひょう が 蒼い ひかり へ かわった！',
                    '「4つ の もんしょう が ひとつ に なるとき、いりえ の 奥 の 扉 は ひらかれ、くろしおごう の 真実 と 宝 は 未来 へ うけつがれる――」',
                    'かいぞく の いりえ 奥 の『くろしお の ふういん せきひ』に、4つ すべて の もんしょう が 黄金 と 蒼色 に ともったよ！ せきひ を しらべ に いこう！',
                  ],
                  cipherTitle: 'さいしゅうまく へ の とびら',
                  cipherLines: [
                    'てちょう で 4つ の れきし だんぺん（嵐・灯台・潮目・誓い）すべて が よめる ように なったよ！',
                    'かいぞく の いりえ 奥 の ふういん せきひ を しらべよう！（さいしゅうまく は つぎの アップデート PHASE 6-ISLAND3c で かいほう よてい！）',
                  ],
                  fragmentId: 'chikai',
                  openNotebookHint: true,
                };
              } else {
                kuroshioSharkSurgeTimerSec = 6.5;
                soundManager.playKuroshioDiscoverySe('buoy_unlock');
                showKuroshioToast(
                  `🔴 ふういん かいひょう かいじょ！（${buoyOutcome.clearedCount} / ${KUROSHIO_TOTAL_BUOYS}）⚡ ブースト +${buoyOutcome.boostGain}%！ サメ に きをつけて！`,
                  4.2,
                );
              }
              modeOrPromptChanged = true;
            }
          }

          // ドック近接時に E/F で桟橋へ安全帰還可能（飛びかかり演出中・リザルト中・モーダル中は無効）
          if (
            input.interactPressed &&
            islandWatercraftSim.nearDockReturn &&
            !watercraftModalPaused &&
            islandWatercraftSim.sharkAttackPhase === 'none'
          ) {
            returnIslandWatercraftToPierInternal(true, true);
            modeOrPromptChanged = true;
          } else {
            playerController?.updateRidingAnimation(dt);
            focusPos.set(
              islandWatercraftSim.x,
              islandWatercraftSim.y + 0.9,
              islandWatercraftSim.z,
            );

            const isSharkAttackSeq = islandWatercraftSim.sharkAttackPhase !== 'none';
            const shakeAmp =
              islandWatercraftSim.cameraShakeSec > 0
                ? islandWatercraftSim.cameraShakeSec * 0.38
                : 0;
            const shakeX = shakeAmp > 0 ? Math.sin(oceanTime * 55.0) * shakeAmp : 0;
            const shakeY = shakeAmp > 0 ? Math.cos(oceanTime * 47.0) * shakeAmp * 0.7 : 0;

            if (isSharkAttackSeq) {
              // 飛びかかり演出用ドラマチックフォーカスカメラ
              const hasSharkNow =
                islandArea?.getSharkWorldPosition(islandSharkPosScratch) ?? false;
              const sideYaw = islandWatercraftSim.yaw + 0.92;
              const camDist = 9.2;
              const camHeight = 3.4;
              islandWatercraftCamPosScratch.set(
                islandWatercraftSim.x - Math.sin(sideYaw) * camDist + shakeX,
                islandWatercraftSim.y + camHeight + shakeY,
                islandWatercraftSim.z - Math.cos(sideYaw) * camDist,
              );
              if (hasSharkNow) {
                islandWatercraftCamLookScratch.set(
                  islandWatercraftSim.x * 0.38 + islandSharkPosScratch.x * 0.62,
                  Math.max(
                    islandWatercraftSim.y + 0.85,
                    islandWatercraftSim.y * 0.35 + islandSharkPosScratch.y * 0.65,
                  ),
                  islandWatercraftSim.z * 0.38 + islandSharkPosScratch.z * 0.62,
                );
              } else {
                islandWatercraftCamLookScratch.set(
                  islandWatercraftSim.x,
                  islandWatercraftSim.y + 1.4,
                  islandWatercraftSim.z,
                );
              }
              camera.position.lerp(
                islandWatercraftCamPosScratch,
                Math.min(1, dt * 8.5),
              );
              camera.lookAt(islandWatercraftCamLookScratch);
              const targetFov = 62.0;
              if (Math.abs(islandWatercraftCamFov - targetFov) > 0.05) {
                islandWatercraftCamFov +=
                  (targetFov - islandWatercraftCamFov) * Math.min(1, dt * 6.5);
                camera.fov = clampGameplayCameraFov(islandWatercraftCamFov);
                camera.updateProjectionMatrix();
              }
              soundManager.updateWatercraftAudio(false, 0, 0, false, 0);
            } else {
              // 通常追従チェイスカメラ（ドラッグ微調整＋走行時自動正面復帰＋ブーストFOV拡大＋衝突シェイク）
              if (Math.abs(input.lookDeltaX) > 1e-4) {
                islandWatercraftCamYawOffset = Math.max(
                  -1.2,
                  Math.min(1.2, islandWatercraftCamYawOffset - input.lookDeltaX * 0.0042),
                );
              } else if (Math.abs(islandWatercraftSim.forwardSpeed) > 2.0) {
                islandWatercraftCamYawOffset *= Math.exp(-3.2 * dt);
              }
              const camYaw = islandWatercraftSim.yaw + islandWatercraftCamYawOffset;
              const speedNorm = Math.min(1, Math.abs(islandWatercraftSim.forwardSpeed) / 26.0);
              const airCamExtraDist = islandWatercraftSim.isAirborne
                ? Math.min(2.2, islandWatercraftSim.jumpY * 0.42)
                : 0;
              const airCamExtraHeight = islandWatercraftSim.isAirborne
                ? Math.min(1.1, islandWatercraftSim.jumpY * 0.16)
                : 0;
              const camDist =
                6.7 +
                speedNorm * 1.15 +
                (islandWatercraftSim.isBoosting ? 0.55 : 0) +
                airCamExtraDist;
              const camHeight = 2.55 + speedNorm * 0.25 + airCamExtraHeight;

              islandWatercraftCamPosScratch.set(
                islandWatercraftSim.x - Math.sin(camYaw) * camDist + shakeX,
                Math.max(
                  islandWatercraftSim.y + 1.4,
                  islandWatercraftSim.y + camHeight + shakeY,
                ),
                islandWatercraftSim.z - Math.cos(camYaw) * camDist,
              );
              islandWatercraftCamLookScratch.set(
                islandWatercraftSim.x + Math.sin(islandWatercraftSim.yaw) * 6.2,
                islandWatercraftSim.y + 1.25,
                islandWatercraftSim.z + Math.cos(islandWatercraftSim.yaw) * 6.2,
              );
              camera.position.lerp(
                islandWatercraftCamPosScratch,
                Math.min(1, dt * 10.5),
              );
              camera.lookAt(islandWatercraftCamLookScratch);

              const targetFov =
                (islandWatercraftSim.isBoosting
                  ? 67.0
                  : BINOCULAR_DEFAULT_TPS_FOV_DEG + speedNorm * 4.5) +
                (islandWatercraftSim.isAirborne ? 4.5 : 0);
              if (Math.abs(islandWatercraftCamFov - targetFov) > 0.05) {
                islandWatercraftCamFov +=
                  (targetFov - islandWatercraftCamFov) * Math.min(1, dt * 6.5);
                camera.fov = clampGameplayCameraFov(islandWatercraftCamFov);
                camera.updateProjectionMatrix();
              }

              // ホオジロザメ接近時の低音警告パルス
              if (
                islandWatercraftSim.sharkWarningLevel > 0.08 &&
                !watercraftModalPaused
              ) {
                islandWatercraftSharkWarnPulseTimerSec -= dt;
                if (islandWatercraftSharkWarnPulseTimerSec <= 0) {
                  soundManager.playWatercraftSharkWarningPulse(
                    islandWatercraftSim.sharkWarningLevel,
                  );
                  islandWatercraftSharkWarnPulseTimerSec =
                    0.95 - islandWatercraftSim.sharkWarningLevel * 0.56;
                }
              } else {
                islandWatercraftSharkWarnPulseTimerSec = 0;
              }

              soundManager.updateWatercraftAudio(
                !watercraftModalPaused,
                islandWatercraftSim.forwardSpeed,
                craftInput.throttle,
                islandWatercraftSim.isBoosting,
                islandWatercraftSim.driftIntensity,
                islandWatercraftSim.isAirborne,
              );
            }

            if (
              islandFishingFoodBuff &&
              islandFishingFoodBuff.watercraftBoostRegenMultiplier > 1.0 &&
              !islandWatercraftSim.isBoosting
            ) {
              islandWatercraftSim.boostGauge = Math.min(
                100,
                islandWatercraftSim.boostGauge +
                  4.0 *
                    (islandFishingFoodBuff.watercraftBoostRegenMultiplier - 1.0) *
                    dt,
              );
            }

            islandArea?.syncWatercraftVisuals(
              dt,
              islandWatercraftSim,
              camera.quaternion,
            );
            islandArea?.syncFishingVisuals(
              dt,
              islandFishingSim,
              islandFishingNabura,
              playerPos,
              0,
              camera.quaternion,
              kuroshioAct3ReadyNow,
              isNightModeNow,
            );
            soundManager.updateFootsteps(0, false, 0, false);
            soundManager.updateIslandAmbientAudio(
              dt,
              true,
              islandWatercraftSim.x,
              islandWatercraftSim.z,
              0,
              nightFactorNow,
            );

            // HUD（タイム・速度・ブースト・サメ警告・ゲージ）を 12Hz 程度で滑らか同期
            islandWatercraftHudEmitAccumSec += dt;
            if (islandWatercraftHudEmitAccumSec >= 0.08) {
              islandWatercraftHudEmitAccumSec = 0;
              modeOrPromptChanged = true;
            }
          }
        } else if (islandFishingSim.active) {
          // PHASE 6-ISLAND2b: 本格うみづり 5フェーズループ＆専用フィッシングカメラ
          soundManager.stopWatercraftAudio();
          soundManager.updateFootsteps(0, false, 0, false);
          islandArea?.setSharkWatercraftContext(false, 0, 0, 0, 0, false);
          const spot = findFishingSpotDef(islandFishingSim.spotId);
          if (playerController) {
            playerController.getPosition(playerPos);
            focusPos.copy(playerPos);
          }

          const keyAimDir: -1 | 0 | 1 =
            input.moveX < -0.25 ? -1 : input.moveX > 0.25 ? 1 : 0;
          const aimDir: -1 | 0 | 1 =
            islandFishingTouchAimDir !== 0 ? islandFishingTouchAimDir : keyAimDir;
          const keyActionHeld =
            input.vehicleHandbrake || input.vehicleThrottle > 0.25;
          const actionHeld = islandFishingTouchActionHeld || keyActionHeld;
          const actionPressed =
            islandFishingActionTapQueued ||
            input.jumpPressed ||
            (actionHeld && !islandFishingPrevActionHeld);
          const actionReleased = !actionHeld && islandFishingPrevActionHeld;
          islandFishingActionTapQueued = false;
          islandFishingPrevActionHeld = actionHeld;

          const oceanTimeNow = islandArea?.getOceanElapsedSec() ?? 0;
          stepFishingSession(
            islandFishingSim,
            { aimDir, actionHeld, actionPressed, actionReleased },
            dt,
            {
              timeOfDay: timeOfDayController?.getMode() ?? 'day',
              weather: weatherController?.getMode() ?? 'sunny',
              nabura: islandFishingNabura,
              luckBuffActive: Boolean(islandFishingFoodBuff?.luckBonusActive),
              compassRareBonus: seaPassivesNow.fishingRareBonus,
              kuroshioAct3Ready: kuroshioAct3ReadyNow,
              getOceanWaveOffset: (x, z) =>
                sampleIslandOceanWaveOffset(x, z, oceanTimeNow),
            },
            Math.random,
            islandFishingEventsScratch,
          );

          const fev = islandFishingEventsScratch;
          if (fev.castStartedNow) {
            soundManager.playFishingCastWhoosh();
            if (!findFishingBaitDef(islandFishingSim.baitId).isLure) {
              islandFishingSave.baits[islandFishingSim.baitId] = Math.max(
                0,
                islandFishingSave.baits[islandFishingSim.baitId] - 1,
              );
              saveIslandFishingImmediate();
            }
            modeOrPromptChanged = true;
          }
          if (fev.castSplashNow) {
            soundManager.playFishingSplash(1.0);
            islandArea?.triggerFishingWaterSplash(
              islandFishingSim.bobberX,
              islandFishingSim.bobberZ,
              1.0,
            );
            modeOrPromptChanged = true;
          }
          if (fev.naburaHitNow) {
            baysideCruiseSystem.showToast(
              '🌊 ナブラ ちょくげき！！',
              'おおもの＆レアざかな 大チャンス！',
              'success',
              2000,
            );
          }
          if (fev.nibbleNow) {
            soundManager.playFishingNibblePlop();
            islandArea?.triggerFishingWaterSplash(
              islandFishingSim.bobberX,
              islandFishingSim.bobberZ,
              0.45,
            );
            modeOrPromptChanged = true;
          }
          if (fev.biteStartedNow) {
            soundManager.playFishingBiteHit();
            islandArea?.triggerFishingWaterSplash(
              islandFishingSim.bobberX,
              islandFishingSim.bobberZ,
              1.3,
            );
            buddyManager?.notifyFishBite();
            modeOrPromptChanged = true;
          }
          if (fev.hookSuccessNow) {
            soundManager.playFishingSplash(1.1);
            buddyManager?.notifyFishHook();
            modeOrPromptChanged = true;
          }
          if (fev.reelTickNow) {
            soundManager.playFishingReelTick(islandFishingSim.lineTension / 100);
          }
          if (fev.dragWarnNow) {
            soundManager.playFishingDragWarn(islandFishingSim.lineTension / 100);
          }
          if (fev.sharkPassTriggeredNow) {
            const sfx = Math.sin(spot.facingYaw);
            const sfz = Math.cos(spot.facingYaw);
            islandArea?.triggerSharkFishingPass(
              spot.standX + sfx * 18.0,
              spot.standZ + sfz * 18.0,
              Math.cos(spot.facingYaw),
              -Math.sin(spot.facingYaw),
            );
            soundManager.playWatercraftSharkWarningPulse(0.9);
            buddyManager?.notifySharkThreat(0.85);
            baysideCruiseSystem.showToast(
              '🦈 ホオジロザメ の せびれ が よこぎった！',
              'いそいで まきあげろ！',
              'warn',
              3200,
            );
            modeOrPromptChanged = true;
          }
          if (
            fev.caughtNow &&
            islandFishingSim.pendingCatch &&
            !islandFishingRevealHandled
          ) {
            islandFishingRevealHandled = true;
            if (islandFishingSim.pendingCatch.isKuroshioSealedBottle) {
              islandFishingSim.revealInfo = {
                ...islandFishingSim.pendingCatch,
                isNewSpecies: false,
                isNewRecord: false,
                previousMaxCm: null,
                bestMaxCm: islandFishingSim.pendingCatch.sizeCm,
                recordDeltaCm: 0,
                remainingToRecordCm: 0,
                sizeRank: 'M',
                savedInCooler: false,
                coolerFull: false,
              };
              islandArea?.showFishingCatchReveal(
                KUROSHIO_SEALED_BOTTLE_ID,
                islandFishingSim.pendingCatch.sizeCm,
              );
              const act3Done = completeKuroshioAct3Bottle(kuroshioMysterySave);
              kuroshioMysterySave = act3Done.nextState;
              if (act3Done.completedNow) {
                persistKuroshioSaveImmediate();
                syncKuroshioVisualsState();
                showKuroshioToast(
                  '🍾 れきし だんぺん ③『潮目』を てちょう に きろく！',
                  4.6,
                );
                buddyManager?.notifyMysteryProgress(kuroshioMysterySave.stage, false);
              }
              kuroshioPendingAct3ModalAfterReveal = true;
              soundManager.playKuroshioDiscoverySe('act3_decode');
              modeOrPromptChanged = true;
            } else {
              const novelty = evaluateCatchNovelty(
                islandFishingSave,
                islandFishingSim.pendingCatch,
              );
              islandFishingSim.revealInfo = {
                ...islandFishingSim.pendingCatch,
                ...novelty,
                savedInCooler: false,
                coolerFull: islandFishingSave.cooler.length >= 20,
              };
              islandArea?.showFishingCatchReveal(
                islandFishingSim.pendingCatch.speciesId,
                islandFishingSim.pendingCatch.sizeCm,
              );
              soundManager.playFishingCatchFanfare(
                islandFishingSim.pendingCatch.rarity,
              );
              const isBigOrRare =
                islandFishingSim.pendingCatch.rarity >= 4 ||
                islandFishingSim.pendingCatch.isBigSize ||
                novelty.sizeRank === 'BIG' ||
                novelty.sizeRank === 'KING';
              buddyManager?.notifyFishCaught(
                isBigOrRare,
                islandFishingSim.pendingCatch.hiragana ||
                  islandFishingSim.pendingCatch.name,
              );
              modeOrPromptChanged = true;
            }
          }
          if (fev.escapedNow || fev.lineSnappedNow) {
            soundManager.playFishingSnapFail();
            if (fev.lineSnappedNow && islandFishingSim.metalJigLost) {
              islandFishingSave.baits.metal_jig = 0;
              saveIslandFishingImmediate();
            }
            modeOrPromptChanged = true;
          }

          // FIX-ISLAND2b-POLISH: 釣り中も毎フレーム Idle アニメ＆上半身IK を更新して Tポーズを根治し、竿と向きを完全同期
          const effectiveFishingYaw =
            islandFishingSim.phase === 'caught_reveal'
              ? spot.facingYaw
              : spot.facingYaw + islandFishingSim.aimYawOffset * 0.55;
          if (playerController) {
            playerController.updateFishingPose(dt, effectiveFishingYaw, {
              phase: islandFishingSim.phase,
              phaseTimerSec: islandFishingSim.phaseTimerSec,
              elapsedSec: oceanTimeNow,
              isChargingCast: islandFishingSim.isChargingCast,
              castPower01: islandFishingSim.castPower01,
              lineTension01: islandFishingSim.lineTension / 100,
              isThrashing: islandFishingSim.isThrashing,
              reelSpinAngle: islandFishingSim.reelSpinAngle,
              aimYawOffset: islandFishingSim.aimYawOffset,
            });
            playerController.getPosition(playerPos);
            focusPos.copy(playerPos);
          }

          // 専用フィッシングカメラ（通常は右肩越し高めから海面を見下ろして遠投ウキを常時視認、お披露目は正面3/4で右カードと非干渉）
          const cfx = Math.sin(effectiveFishingYaw);
          const cfz = Math.cos(effectiveFishingYaw);
          // Three.js Y-up (+Z正面) では右方向ベクトルは (-cos(yaw), 0, +sin(yaw))
          const crx = -Math.cos(effectiveFishingYaw);
          const crz = Math.sin(effectiveFishingYaw);
          if (islandFishingSim.phase === 'caught_reveal') {
            islandFishingCamPosScratch.set(
              playerPos.x + cfx * 2.75 + crx * 0.92,
              playerPos.y + 1.54,
              playerPos.z + cfz * 2.75 + crz * 0.92,
            );
            islandFishingCamLookScratch.set(
              playerPos.x + cfx * 0.85 - crx * 0.22,
              playerPos.y + 1.28,
              playerPos.z + cfz * 0.85 - crz * 0.22,
            );
          } else {
            islandFishingCamPosScratch.set(
              playerPos.x - cfx * 2.45 + crx * 1.38,
              playerPos.y + 2.9,
              playerPos.z - cfz * 2.45 + crz * 1.38,
            );
            if (islandFishingSim.phase === 'aim') {
              islandFishingCamLookScratch.set(
                playerPos.x + (islandFishingSim.castTargetX - playerPos.x) * 0.86,
                ISLAND_WATER_Y + 0.12,
                playerPos.z + (islandFishingSim.castTargetZ - playerPos.z) * 0.86,
              );
            } else if (islandFishingSim.phase === 'casting') {
              islandFishingCamLookScratch.set(
                playerPos.x + (islandFishingSim.bobberX - playerPos.x) * 0.84,
                Math.max(
                  ISLAND_WATER_Y + 0.12,
                  ISLAND_WATER_Y + (islandFishingSim.bobberY - ISLAND_WATER_Y) * 0.45,
                ),
                playerPos.z + (islandFishingSim.bobberZ - playerPos.z) * 0.84,
              );
            } else if (islandFishingSim.phase === 'fighting') {
              const fdx = islandFishingSim.bobberX - playerPos.x;
              const fdz = islandFishingSim.bobberZ - playerPos.z;
              const fDist = Math.hypot(fdx, fdz);
              const clampedX = fDist < 6.0 ? cfx * 6.0 : fdx;
              const clampedZ = fDist < 6.0 ? cfz * 6.0 : fdz;
              islandFishingCamLookScratch.set(
                playerPos.x + clampedX * 0.84,
                ISLAND_WATER_Y + 0.15,
                playerPos.z + clampedZ * 0.84,
              );
            } else if (
              islandFishingSim.phase === 'escaped' ||
              islandFishingSim.phase === 'line_snapped'
            ) {
              islandFishingCamLookScratch.set(
                playerPos.x + cfx * 12.0,
                ISLAND_WATER_Y + 0.2,
                playerPos.z + cfz * 12.0,
              );
            } else {
              // waiting / nibble / bite: 着水ウキ位置を中心に軽く見下ろして常時ハッキリ視認
              islandFishingCamLookScratch.set(
                playerPos.x + (islandFishingSim.bobberX - playerPos.x) * 0.9,
                ISLAND_WATER_Y + 0.1,
                playerPos.z + (islandFishingSim.bobberZ - playerPos.z) * 0.9,
              );
            }
          }
          camera.position.lerp(
            islandFishingCamPosScratch,
            Math.min(1, dt * 6.5),
          );
          camera.lookAt(islandFishingCamLookScratch);

          islandArea?.updateArea(dt, 'none', 0, playerPos.x, playerPos.z);
          islandArea?.syncWatercraftVisuals(dt, islandWatercraftSim, camera.quaternion);
          islandArea?.syncFishingVisuals(
            dt,
            islandFishingSim,
            islandFishingNabura,
            playerPos,
            effectiveFishingYaw,
            camera.quaternion,
            kuroshioAct3ReadyNow,
            isNightModeNow,
          );
          soundManager.updateIslandAmbientAudio(
            dt,
            true,
            playerPos.x,
            playerPos.z,
            playerPos.y,
            nightFactorNow,
          );

          islandFishingHudEmitAccumSec += dt;
          if (islandFishingHudEmitAccumSec >= 0.066) {
            islandFishingHudEmitAccumSec = 0;
            modeOrPromptChanged = true;
          }
        } else {
          soundManager.stopWatercraftAudio();
          islandArea?.setSharkWatercraftContext(false, 0, 0, 0, 0, false);
          let islandInputConsumed = false;

          // PHASE 6-ISLAND1b: ビーチチェア 8 脚・木製ベンチ 3 基からの起立
          if (controlMode === 'foot' && streetLifeSystem.isSittingOnBench()) {
            if (
              Math.hypot(input.moveX, input.moveY) > 0.16 ||
              input.jumpPressed ||
              input.interactPressed ||
              input.streetInteractPressed
            ) {
              standUpFromBench();
              islandInputConsumed = true;
              modeOrPromptChanged = true;
            }
          }

          // 専用「🪑 すわる / 🚶 たつ」ボタン
          if (
            !islandInputConsumed &&
            input.streetInteractPressed &&
            controlMode === 'foot' &&
            !isHomeUiBlocking
          ) {
            if (handleStreetLifeAction()) {
              modeOrPromptChanged = true;
            }
            islandInputConsumed = true;
          }

          // 統合 E/F インタラクト（水上バイクドック・船・案内所 > 宝物 > 双眼鏡 > 近い方の座席/NPC）
          if (
            !islandInputConsumed &&
            input.interactPressed &&
            playerController &&
            !isHomeUiBlocking
          ) {
            if (
              islandNearbyWatercraftDock &&
              openIslandWatercraftMenuInternal()
            ) {
              modeOrPromptChanged = true;
            } else if (
              islandFishingNearbyKind === 'shop' &&
              openIslandFishingModalInternal('shop')
            ) {
              modeOrPromptChanged = true;
            } else if (
              islandFishingNearbyKind === 'bbq' &&
              openIslandFishingModalInternal('bbq')
            ) {
              modeOrPromptChanged = true;
            } else if (
              islandFishingNearbyKind === 'spot' &&
              islandFishingNearbySpotId !== null &&
              startIslandFishingAtSpotInternal(islandFishingNearbySpotId)
            ) {
              modeOrPromptChanged = true;
            } else if (
              baysideCruiseSystem.getNearbyKind() !== 'none' &&
              executeCruiseInteractAction()
            ) {
              modeOrPromptChanged = true;
            } else if (
              islandNearbyTreasureId !== null &&
              inspectNearbyIslandTreasureInternal()
            ) {
              modeOrPromptChanged = true;
            } else if (
              islandNearbyBinoculars &&
              enterIslandBinocularsInternal()
            ) {
              modeOrPromptChanged = true;
            } else if (
              kuroshioNearbyKind !== 'none' &&
              interactNearbyKuroshioObjectInternal()
            ) {
              modeOrPromptChanged = true;
            } else {
              const hasSeatPrompt = streetLifeSystem.getPromptKind() === 'bench';
              const hasTalkPrompt = nearbyIslandNpcScratch.found;
              if (hasSeatPrompt && hasTalkPrompt) {
                if (
                  streetLifeSystem.getPromptDistanceMeters() <=
                  nearbyIslandNpcScratch.distanceMeters
                ) {
                  if (handleStreetLifeAction()) modeOrPromptChanged = true;
                } else if (startNpcDialogueWithNearby()) {
                  modeOrPromptChanged = true;
                }
              } else if (hasSeatPrompt) {
                if (handleStreetLifeAction()) modeOrPromptChanged = true;
              } else if (hasTalkPrompt) {
                if (startNpcDialogueWithNearby()) modeOrPromptChanged = true;
              }
            }
          }

          let groundY = activeCw.getGroundHeightAtY(
            playerPos.x,
            playerPos.z,
            playerPos.y,
          );
          if (playerController && streetLifeSystem.isSittingOnBench()) {
            playerController.updateBenchSit(dt);
            playerController.getPosition(playerPos);
            focusPos.copy(playerPos);
            groundY = activeCw.getGroundHeightAtY(
              playerPos.x,
              playerPos.z,
              playerPos.y,
            );
            const seat = streetLifeSystem.getActiveBench();
            if (seat) {
              const benchGy = activeCw.getGroundHeight(seat.benchX, seat.benchZ);
              benchPosScratch.set(seat.benchX, benchGy, seat.benchZ);
              tpsCamera.updateBenchScenic(
                dt,
                benchPosScratch,
                seat.facingYaw,
                benchGy,
                streetLifeSystem.getBenchElapsedSec(),
              );
            }
            soundManager.updateFootsteps(dt, false, 0, false);
          } else {
            if (playerController) {
              playerController.setSpeedMultiplier(
                Math.max(
                  streetLifeSystem.getPlayerSpeedMultiplier(),
                  konbiniShopSystem.getPlayerSpeedMultiplier(),
                  homeGarageSystem.getPlayerSpeedMultiplier(),
                  islandFishingFoodBuff?.dashSpeedMultiplier ?? 1.0,
                ),
              );
              playerController.update(dt, input, tpsCamera.getYaw());
              playerController.getPosition(playerPos);
            }
            if (islandShoreToastPending) {
              islandShoreToastPending = false;
              modeOrPromptChanged = true;
            }
            focusPos.copy(playerPos);
            groundY = activeCw.getGroundHeightAtY(
              playerPos.x,
              playerPos.z,
              playerPos.y,
            );
            tpsCamera.update(dt, playerPos, groundY);
            if (playerController) {
              const landingSpeed = playerController.consumeLandingSpeed();
              if (landingSpeed > 0) {
                soundManager.playLanding(landingSpeed);
              }
              soundManager.updateFootsteps(
                dt,
                playerController.getIsGrounded(),
                playerController.getHorizontalSpeed(),
                playerController.getLocomotionState() === 'run',
                false,
                false,
              );
            }
          }

          islandArea?.updateArea(dt, 'none', 0, playerPos.x, playerPos.z);
          islandArea?.syncWatercraftVisuals(dt, islandWatercraftSim, camera.quaternion);
          islandArea?.syncFishingVisuals(
            dt,
            islandFishingSim,
            islandFishingNabura,
            playerPos,
            playerController?.getYaw() ?? 0,
            camera.quaternion,
            kuroshioAct3ReadyNow,
            isNightModeNow,
          );
          soundManager.updateIslandAmbientAudio(
            dt,
            true,
            playerPos.x,
            playerPos.z,
            groundY,
            nightFactorNow,
          );

          const isIslandSitting = streetLifeSystem.isSittingOnBench();
          const canIslandFootInteract =
            controlMode === 'foot' &&
            playerController !== null &&
            !isHomeUiBlocking &&
            !isIslandSitting;

          // ビーチチェア・ベンチ着座プロンプト更新
          const islandSeatTick = streetLifeSystem.updateIsland(
            dt,
            controlMode === 'foot' && playerController !== null && !isHomeUiBlocking,
            playerPos.x,
            playerPos.z,
          );
          if (islandSeatTick.stateChanged) {
            modeOrPromptChanged = true;
          }

          // たからセンサー＆近接きらめきパーティクル＆ソナー音
          const sensor = evaluateTreasureSensor(
            playerPos.x,
            playerPos.z,
            islandTreasureState.discoveredIds,
            islandTreasureSensorEnabled,
          );
          islandArea?.setTreasureSparkleTarget(
            sensor.showSparkle ? sensor.nearestId : null,
          );
          const nextSensorDist =
            sensor.nearestDistanceMeters !== null
              ? Math.round(sensor.nearestDistanceMeters)
              : null;
          if (
            islandTreasureSensorBand !== sensor.band ||
            islandTreasureSensorLabel !== sensor.statusLabel ||
            islandTreasureSensorDist !== nextSensorDist
          ) {
            islandTreasureSensorBand = sensor.band;
            islandTreasureSensorLabel = sensor.statusLabel;
            islandTreasureSensorDist = nextSensorDist;
            modeOrPromptChanged = true;
          }
          if (
            canIslandFootInteract &&
            sensor.sonarIntervalSec > 0 &&
            (sensor.band === 'far' ||
              sensor.band === 'close' ||
              sensor.band === 'very_close')
          ) {
            islandTreasureSonarTimerSec -= dt;
            if (islandTreasureSonarTimerSec <= 0) {
              islandTreasureSonarTimerSec = sensor.sonarIntervalSec;
              soundManager.playTreasureSonarPing(sensor.band);
            }
          } else {
            islandTreasureSonarTimerSec = 0.25;
          }

          // 至近宝物・灯台双眼鏡・桟橋水上バイクドックプロンプト
          const nearbyTreasure = canIslandFootInteract
            ? findNearbyInspectableTreasure(
                playerPos.x,
                playerPos.z,
                islandTreasureState.discoveredIds,
              )
            : null;
          const nextTreasureId = nearbyTreasure ? nearbyTreasure.id : null;
          if (nextTreasureId !== islandNearbyTreasureId) {
            islandNearbyTreasureId = nextTreasureId;
            islandNearbyTreasureName = nearbyTreasure ? nearbyTreasure.name : '';
            islandNearbyTreasureVerb = nearbyTreasure
              ? nearbyTreasure.inspectVerb
              : '';
            modeOrPromptChanged = true;
          }

          const nextNearbyBino =
            canIslandFootInteract &&
            Math.hypot(
              playerPos.x - ISLAND_BINOCULARS_SPEC.x,
              playerPos.z - ISLAND_BINOCULARS_SPEC.z,
            ) <= ISLAND_BINOCULARS_SPEC.interactRange;
          if (nextNearbyBino !== islandNearbyBinoculars) {
            islandNearbyBinoculars = nextNearbyBino;
            modeOrPromptChanged = true;
          }

          const nextNearbyWatercraft =
            canIslandFootInteract &&
            Math.hypot(
              playerPos.x - ISLAND_WATERCRAFT_DOCK_SPEC.interactX,
              playerPos.z - ISLAND_WATERCRAFT_DOCK_SPEC.interactZ,
            ) <= ISLAND_WATERCRAFT_DOCK_SPEC.interactRange;
          if (nextNearbyWatercraft !== islandNearbyWatercraftDock) {
            islandNearbyWatercraftDock = nextNearbyWatercraft;
            modeOrPromptChanged = true;
          }

          // PHASE 6-ISLAND2b: つりぐや・うみべBBQ・3釣りスポット近接判定
          let nextFishKind: FishingNearbyKind = 'none';
          let nextFishSpotId: FishingSpotId | null = null;
          let nextFishSpotLabel = '';
          if (canIslandFootInteract) {
            const dShop = Math.hypot(
              playerPos.x - ISLAND_FISHING_SHOP_SPEC.interactX,
              playerPos.z - ISLAND_FISHING_SHOP_SPEC.interactZ,
            );
            const dBbq = Math.hypot(
              playerPos.x - ISLAND_BBQ_GRILL_SPEC.interactX,
              playerPos.z - ISLAND_BBQ_GRILL_SPEC.interactZ,
            );
            if (dShop <= ISLAND_FISHING_SHOP_SPEC.interactRange && dShop <= dBbq) {
              nextFishKind = 'shop';
              nextFishSpotLabel = 'しおかぜ つりぐや';
            } else if (dBbq <= ISLAND_BBQ_GRILL_SPEC.interactRange) {
              nextFishKind = 'bbq';
              nextFishSpotLabel = 'うみべ BBQ キッチン';
            } else {
              for (let i = 0; i < ISLAND_FISHING_SPOTS.length; i += 1) {
                const sp = ISLAND_FISHING_SPOTS[i];
                const ds = Math.hypot(
                  playerPos.x - sp.standX,
                  playerPos.z - sp.standZ,
                );
                if (ds <= sp.interactRange) {
                  nextFishKind = 'spot';
                  nextFishSpotId = sp.id;
                  nextFishSpotLabel = sp.hiraganaLabel;
                  break;
                }
              }
            }
          }
          if (
            nextFishKind !== islandFishingNearbyKind ||
            nextFishSpotId !== islandFishingNearbySpotId
          ) {
            islandFishingNearbyKind = nextFishKind;
            islandFishingNearbySpotId = nextFishSpotId;
            islandFishingNearbySpotLabel = nextFishSpotLabel;
            modeOrPromptChanged = true;
          }

          // PHASE 6-ISLAND3a: 黒潮号ミステリー近接オブジェクト
          if (canIslandFootInteract) {
            const nearK = findNearbyKuroshioInteractable(
              playerPos.x,
              playerPos.z,
              kuroshioMysterySave.stage,
            );
            if (
              nearK.kind !== kuroshioNearbyKind ||
              nearK.label !== kuroshioNearbyLabel ||
              nearK.verb !== kuroshioNearbyVerb
            ) {
              kuroshioNearbyKind = nearK.kind;
              kuroshioNearbyLabel = nearK.label;
              kuroshioNearbyVerb = nearK.verb;
              modeOrPromptChanged = true;
            }
          } else if (kuroshioNearbyKind !== 'none') {
            kuroshioNearbyKind = 'none';
            kuroshioNearbyLabel = '';
            kuroshioNearbyVerb = '';
            modeOrPromptChanged = true;
          }

          if (canIslandFootInteract && islandArea) {
            islandArea.findNearestTalkableNpc(
              playerPos.x,
              playerPos.z,
              nearbyIslandNpcScratch,
              playerPos.y,
            );
          } else {
            nearbyIslandNpcScratch.found = false;
            nearbyIslandNpcScratch.npcId = '';
            nearbyIslandNpcScratch.distanceMeters = Infinity;
          }
          const curIslandTalkNpcId = nearbyIslandNpcScratch.found
            ? nearbyIslandNpcScratch.npcId
            : null;
          if (curIslandTalkNpcId !== lastNearbyTalkNpcId) {
            lastNearbyTalkNpcId = curIslandTalkNpcId;
            modeOrPromptChanged = true;
          }
          if (
            baysideCruiseSystem.updateForIsland(
              dt,
              now,
              canIslandFootInteract,
              playerPos.x,
              playerPos.z,
              {
                onCruiseFinished: () => {
                  finishIslandVoyage('takeshiba', true);
                },
              },
            )
          ) {
            modeOrPromptChanged = true;
          }
        }
      }
    } else {
    soundManager.stopIslandAmbientAudio();
    soundManager.stopWatercraftAudio();
    soundManager.updateBayCruiseAudio(0, false, false, 0, 0);
    // 5-F3c-2: 降車後のブランコ・スプリング木馬は常に自然な減衰振動で静止状態へ戻す
    playgroundPlaySystem.updatePassiveDamping(dt);

    // 5-F2 / 5-F3c-2 / HOME-05: ベンチ着座中・自宅ソファ着座中・公園遊具プレイ中の排他入力処理
    let streetInputConsumed = false;
    if (controlMode === 'foot' && playgroundPlaySystem.isPlaying() && playerController) {
      if (input.playgroundInteractPressed || input.interactPressed) {
        if (playgroundPlaySystem.exitPlay(playerController, collisionWorld, false)) {
          playerController.getPosition(playerPos);
          focusPos.copy(playerPos);
          tpsCamera.alignBehind(playerController.getYaw());
          inputManager.setTouchPlaygroundAction(false);
          streetInputConsumed = true;
          modeOrPromptChanged = true;
        }
      }
    } else if (controlMode === 'foot' && streetLifeSystem.isSittingOnBench()) {
      if (
        Math.hypot(input.moveX, input.moveY) > 0.16 ||
        input.jumpPressed ||
        input.interactPressed ||
        input.streetInteractPressed
      ) {
        standUpFromBench();
        streetInputConsumed = true;
        modeOrPromptChanged = true;
      }
    } else if (controlMode === 'foot' && homeGarageSystem.isSittingOnHomeSeat()) {
      if (
        Math.hypot(input.moveX, input.moveY) > 0.16 ||
        input.jumpPressed ||
        input.interactPressed
      ) {
        standUpFromHomeSeat();
        streetInputConsumed = true;
        modeOrPromptChanged = true;
      }
    }

    // 5-F3c-2: 公園遊具の開始（専用タッチボタン：徒歩・接地・非ベンチ/非自宅着座・非乗車のみ許可）
    if (
      !streetInputConsumed &&
      input.playgroundInteractPressed &&
      controlMode === 'foot' &&
      playerController &&
      playerController.getIsGrounded() &&
      !streetLifeSystem.isSittingOnBench() &&
      !homeGarageSystem.isSittingOnHomeSeat() &&
      !homeGarageSystem.isShowerActive() &&
      !playgroundPlaySystem.isPlaying()
    ) {
      if (playgroundPlaySystem.startFromPrompt(playerController, playerPos, collisionWorld)) {
        playerController.getPosition(playerPos);
        focusPos.copy(playerPos);
        soundManager.updateFootsteps(0, false, 0, false);
        modeOrPromptChanged = true;
      }
      streetInputConsumed = true;
    }

    // 5-F2: 犬なで・自販機購入・ベンチ着座（専用タッチボタン）
    if (
      !streetInputConsumed &&
      input.streetInteractPressed &&
      controlMode === 'foot' &&
      !playgroundPlaySystem.isPlaying() &&
      !homeGarageSystem.isSittingOnHomeSeat() &&
      !homeGarageSystem.isShowerActive()
    ) {
      if (handleStreetLifeAction()) {
        modeOrPromptChanged = true;
      }
      streetInputConsumed = true;
    }

    // 2-B3 / 2-C / 5-F1 / 5-F3c-2 / 5-HOME1 / 5-NPC3a / HOME-05 / 07B / 12 / 6-TRAIN1a: 徒歩 <-> 運転の乗降・駅・自宅・遊具・街歩き・NPC会話インタラクト（E/F キーまたはタッチボタン）
    if (input.interactPressed && playerController && !streetInputConsumed) {
      if (controlMode === 'foot') {
        const nearest = findNearestEnterableVehicle(playerPos);
        const homePrompt = homeGarageSystem.getPromptKind();
        if (!nearest && trainTransitSystem.getNearbyKind() !== 'none') {
          if (executeTrainInteractAction()) {
            modeOrPromptChanged = true;
          }
        } else if (
          homePrompt !== 'none' &&
          homePrompt !== 'garage_store' &&
          (homePrompt !== 'garage_manage' || !nearest)
        ) {
          if (executeHomePromptAction()) {
            modeOrPromptChanged = true;
          }
        } else if (
          !nearest &&
          playgroundPlaySystem.hasPrompt() &&
          playerController.getIsGrounded() &&
          !streetLifeSystem.isSittingOnBench() &&
          !homeGarageSystem.isSittingOnHomeSeat() &&
          !homeGarageSystem.isShowerActive() &&
          (streetLifeSystem.getPromptKind() === 'none' ||
            playgroundPlaySystem.getPromptDistance() <= 2.35)
        ) {
          if (
            playgroundPlaySystem.startFromPrompt(
              playerController,
              playerPos,
              collisionWorld,
            )
          ) {
            playerController.getPosition(playerPos);
            focusPos.copy(playerPos);
            soundManager.updateFootsteps(0, false, 0, false);
            modeOrPromptChanged = true;
          }
        } else if (!nearest && streetLifeSystem.getPromptKind() !== 'none') {
          // 5-F2: 乗車可能な車両が近くに無ければ E/F で街歩きアクションを実行
          if (handleStreetLifeAction()) {
            modeOrPromptChanged = true;
          }
        } else if (
          !nearest &&
          kuroshioNearbyKind === 'city_news_vision' &&
          interactNearbyKuroshioObjectInternal()
        ) {
          modeOrPromptChanged = true;
        } else if (!nearest && nearbyTalkableCitizenScratch.found) {
          // 5-NPC3a: 近くに会話可能な市民NPCがいれば E/F で話しかける
          if (startNpcDialogueWithNearby()) {
            modeOrPromptChanged = true;
          }
        } else if (nearest) {
          japaneseLandmarks.resetKonbiniNorthState(konbiniNorthScratch);
          konbiniShopSystem.clearTransientSessionState();
          controlMode = 'vehicle';
          activeVehicle = nearest;
          nearbyVehicle = null;
          activeVehicle.setOccupied(true);
          const riderMount = nearest.getRiderMount();
          if (nearest.isBicycle()) {
            playerController.enterBicycleRide(
              nearest.getRiderAnchor(),
              riderMount?.animationName ?? 'Driving',
            );
            // 乗車直後の最初のフレームから即座に自然な片足つき乗車姿勢を適用
            playerController.updateBicycleRide(
              0,
              nearest.getBicycleRideState(bicycleRideStateScratch),
            );
          } else if (isTwoWheeledVehicle(nearest.getType()) && riderMount) {
            playerController.enterBikeRide(
              nearest.getRiderAnchor(),
              riderMount.offsetY,
              riderMount.offsetZ,
              riderMount.forwardLeanRad,
              riderMount.animationName,
            );
          } else {
            playerController.setVisible(false);
          }
          tpsCamera.alignBehind(activeVehicle.getYaw());
          modeOrPromptChanged = true;
        }
      } else if (
        controlMode === 'vehicle' &&
        activeVehicle &&
        activeVehicle.canExit()
      ) {
        const exit = activeVehicle.computeExitTransform();
        const wasTwoWheeled = isTwoWheeledVehicle(activeVehicle.getType());
        activeVehicle.setOccupied(false);
        activeVehicle = null;
        if (wasTwoWheeled) {
          playerController.exitBikeRide(scene, exit.x, exit.y, exit.z, exit.yaw);
        } else {
          playerController.teleportTo(exit.x, exit.y, exit.z, exit.yaw);
          playerController.setVisible(true);
        }
        playerController.getPosition(playerPos);
        controlMode = 'foot';
        tpsCamera.alignBehind(exit.yaw);
        modeOrPromptChanged = true;
      }
    }

    if (controlMode === 'vehicle' && activeVehicle) {
      for (const vc of vehicleControllers) {
        if (vc === activeVehicle) {
          vc.update(dt, {
            steer: input.vehicleSteer,
            throttle: input.vehicleThrottle,
            brake: input.vehicleBrake,
            handbrake: input.vehicleHandbrake,
          });
        } else {
          vc.update(dt, null);
        }
      }
      const isBicycle = activeVehicle.isBicycle();
      const isTwoWheeled = isTwoWheeledVehicle(activeVehicle.getType());
      if (isBicycle && input.bellPressed) {
        soundManager.playBicycleBell();
        // 5-F2: ベル音で周囲の歩行者が振り向いて避け、ハトが飛び立つ
        activeVehicle.getPosition(tempVehiclePos);
        pedestrianManager.notifyDisturbance(tempVehiclePos.x, tempVehiclePos.z, 9.5);
        if ((wildlifeSystem?.triggerDisturbance(tempVehiclePos.x, tempVehiclePos.z, 12.0) ?? 0) > 0) {
          soundManager.playPigeonFlush();
        }
      }
      if (!isBicycle && input.hornPressed) {
        // 5-F2 / 5-VEH1: 車種別クラクション（バス低音エアーホーン・スーパーカー高音等）
        // 5-LOOP1: アンロック済みスペシャルホーン（個人車両のみ・バスは純正エアーホーン維持）
        soundManager.playCarHorn(
          activeVehicle.getAudioProfile(),
          isBusVehicle(activeVehicle) ? 'standard' : missionLoopSystem.getSelectedHornId(),
        );
        activeVehicle.getPosition(tempVehiclePos);
        pedestrianManager.notifyDisturbance(tempVehiclePos.x, tempVehiclePos.z, 12.5);
        if ((wildlifeSystem?.triggerDisturbance(tempVehiclePos.x, tempVehiclePos.z, 15.0) ?? 0) > 0) {
          soundManager.playPigeonFlush();
        }
      }
      if (isBicycle && playerController) {
        activeVehicle.getBicycleRideState(bicycleRideStateScratch);
        playerController.updateBicycleRide(dt, bicycleRideStateScratch);
      } else if (isTwoWheeled && playerController) {
        playerController.updateRidingAnimation(dt);
      }
      activeVehicle.getPosition(focusPos);

      const groundY = collisionWorld.getGroundHeight(focusPos.x, focusPos.z);
      tpsCamera.updateDriving(
        dt,
        focusPos,
        activeVehicle.getYaw(),
        activeVehicle.getSpeed(),
        groundY,
        activeVehicle.getId(),
        isTwoWheeled,
        isBicycle,
        activeVehicle.getCameraProfile(),
      );

      const nextCanExit = activeVehicle.canExit();
      if (
        canEnterVehicle !== false ||
        canExitVehicle !== nextCanExit ||
        nearbyVehicle !== null
      ) {
        canEnterVehicle = false;
        canExitVehicle = nextCanExit;
        nearbyVehicle = null;
        modeOrPromptChanged = true;
      }

      // 3-D: 乗車中サウンド（エンジン音・走行音・急ブレーキスキッド音）
      const vSpeedMs = activeVehicle.getSpeed();
      vehicleAudioFrame.isDriving = !activeVehicle.isWrecked();
      vehicleAudioFrame.speedKmh = Math.abs(vSpeedMs) * 3.6;
      vehicleAudioFrame.maxSpeedKmh = activeVehicle.getMaxForwardSpeedKmh();
      vehicleAudioFrame.throttle = activeVehicle.isBurning() ? 0 : input.vehicleThrottle;
      vehicleAudioFrame.brake = input.vehicleBrake;
      vehicleAudioFrame.handbrake = input.vehicleHandbrake;
      vehicleAudioFrame.isReversing = vSpeedMs < -0.15;
      vehicleAudioFrame.profile = activeVehicle.getAudioProfile();
      soundManager.updateVehicleAudio(vehicleAudioFrame);
      soundManager.updateFootsteps(dt, false, 0, false);

      // 5-F3a: 車・バイク・自転車の水たまり通過時タイヤ水しぶき＆水はね音（シャーッ）
      if (Math.abs(vSpeedMs) > 0.85 && rainPuddles.getPuddleLevel() > 0.18) {
        const dims = activeVehicle.getDimensions();
        if (
          rainPuddles.emitVehicleWheelSplashes(
            focusPos.x,
            focusPos.z,
            activeVehicle.getYaw(),
            dims.width * 0.5,
            dims.length * 0.5,
            vSpeedMs,
            isTwoWheeled,
            dt,
            true,
          )
        ) {
          soundManager.playTirePuddleSplash(Math.abs(vSpeedMs) * 3.6, isTwoWheeled);
        }
      }
    } else if (
      playerController &&
      streetLifeSystem.isSittingOnBench()
    ) {
      // 5-F2: ベンチ休憩＆街眺めモード（環境ビデオ風ゆったりパンカメラ・足音停止）
      for (const vc of vehicleControllers) {
        vc.update(dt, null);
      }
      playerController.updateBenchSit(dt);
      playerController.getPosition(playerPos);
      focusPos.copy(playerPos);
      const seat = streetLifeSystem.getActiveBench();
      if (seat) {
        const benchGy = collisionWorld.getGroundHeight(seat.benchX, seat.benchZ);
        benchPosScratch.set(seat.benchX, benchGy, seat.benchZ);
        tpsCamera.updateBenchScenic(
          dt,
          benchPosScratch,
          seat.facingYaw,
          benchGy,
          streetLifeSystem.getBenchElapsedSec(),
        );
      }
      if (canEnterVehicle || canExitVehicle || nearbyVehicle !== null) {
        canEnterVehicle = false;
        canExitVehicle = false;
        nearbyVehicle = null;
        modeOrPromptChanged = true;
      }
      vehicleAudioFrame.isDriving = false;
      vehicleAudioFrame.speedKmh = 0;
      vehicleAudioFrame.throttle = 0;
      vehicleAudioFrame.brake = 0;
      vehicleAudioFrame.handbrake = false;
      vehicleAudioFrame.isReversing = false;
      soundManager.updateVehicleAudio(vehicleAudioFrame);
      soundManager.updateFootsteps(dt, false, 0, false);
    } else if (playerController && homeGarageSystem.isShowerActive()) {
      // HOME-07B: 2F シャワー入浴演出モード（その場待機＋カメラ緩やかパン＋車両/足音停止）
      for (const vc of vehicleControllers) {
        vc.update(dt, null);
      }
      playerController.update(dt, input, tpsCamera.getYaw());
      playerController.getPosition(playerPos);
      focusPos.copy(playerPos);
      const groundY = collisionWorld.getGroundHeightAtY(
        playerPos.x,
        playerPos.z,
        playerPos.y,
      );
      homeShowerElapsedSec += dt;
      tpsCamera.updateBenchScenic(
        dt,
        playerPos,
        homeShowerCameraBaseYaw,
        groundY,
        homeShowerElapsedSec,
      );
      if (canEnterVehicle || canExitVehicle || nearbyVehicle !== null) {
        canEnterVehicle = false;
        canExitVehicle = false;
        nearbyVehicle = null;
        modeOrPromptChanged = true;
      }
      vehicleAudioFrame.isDriving = false;
      vehicleAudioFrame.speedKmh = 0;
      vehicleAudioFrame.throttle = 0;
      vehicleAudioFrame.brake = 0;
      vehicleAudioFrame.handbrake = false;
      vehicleAudioFrame.isReversing = false;
      soundManager.updateVehicleAudio(vehicleAudioFrame);
      soundManager.updateFootsteps(dt, false, 0, false);
    } else if (playerController && homeGarageSystem.isSittingOnHomeSeat()) {
      // HOME-05 / FIX-BENCH-HEAD: 自宅ソファ・書斎チェア着座モード（首・頭安全角クランプ＋ゆったり室内カメラ）
      for (const vc of vehicleControllers) {
        vc.update(dt, null);
      }
      playerController.updateHomeSeat(dt);
      playerController.getPosition(playerPos);
      focusPos.copy(playerPos);
      const groundY = collisionWorld.getGroundHeightAtY(
        playerPos.x,
        playerPos.z,
        playerPos.y,
      );
      homeSeatElapsedSec += dt;
      tpsCamera.updateBenchScenic(
        dt,
        playerPos,
        homeSeatCameraBaseYaw,
        groundY,
        homeSeatElapsedSec,
      );
      if (canEnterVehicle || canExitVehicle || nearbyVehicle !== null) {
        canEnterVehicle = false;
        canExitVehicle = false;
        nearbyVehicle = null;
        modeOrPromptChanged = true;
      }
      vehicleAudioFrame.isDriving = false;
      vehicleAudioFrame.speedKmh = 0;
      vehicleAudioFrame.throttle = 0;
      vehicleAudioFrame.brake = 0;
      vehicleAudioFrame.handbrake = false;
      vehicleAudioFrame.isReversing = false;
      soundManager.updateVehicleAudio(vehicleAudioFrame);
      soundManager.updateFootsteps(dt, false, 0, false);
    } else if (playerController && playgroundPlaySystem.isPlaying()) {
      // 5-F3c-2: さくら中央公園 遊具プレイ中（ブランコこぎ・すべり台登り＆滑走・木馬ゆらし）
      for (const vc of vehicleControllers) {
        vc.update(dt, null);
      }
      playgroundInputScratch.moveX = input.moveX;
      playgroundInputScratch.moveY = input.moveY;
      playgroundInputScratch.actionPressed = input.playgroundActionPressed;
      playgroundInputScratch.actionHeld = input.playgroundActionHeld;
      const playTick = playgroundPlaySystem.updateActivePlay(
        dt,
        playgroundInputScratch,
        playerController,
        collisionWorld,
        playgroundAudioCallbacks,
      );
      playerController.getPosition(playerPos);
      focusPos.copy(playerPos);

      if (playTick.exited) {
        tpsCamera.alignBehind(playerController.getYaw());
        inputManager.setTouchPlaygroundAction(false);
        const groundY = collisionWorld.getGroundHeight(playerPos.x, playerPos.z);
        tpsCamera.update(dt, playerPos, groundY);
        modeOrPromptChanged = true;
      } else {
        const camTarget = playgroundPlaySystem.getCameraTarget(playerPos);
        const groundY = collisionWorld.getGroundHeight(playerPos.x, playerPos.z);
        if (camTarget) {
          tpsCamera.updatePlayground(
            dt,
            camTarget.focusX,
            camTarget.focusY,
            camTarget.focusZ,
            camTarget.preferredYaw,
            camTarget.preferredDistance,
            camTarget.preferredPitch,
            groundY,
            camTarget.ignoreColliderId,
          );
        } else {
          tpsCamera.update(dt, playerPos, groundY);
        }
        if (playTick.stateChanged) {
          modeOrPromptChanged = true;
        }
      }

      if (canEnterVehicle || canExitVehicle || nearbyVehicle !== null) {
        canEnterVehicle = false;
        canExitVehicle = false;
        nearbyVehicle = null;
        modeOrPromptChanged = true;
      }
      vehicleAudioFrame.isDriving = false;
      vehicleAudioFrame.speedKmh = 0;
      vehicleAudioFrame.throttle = 0;
      vehicleAudioFrame.brake = 0;
      vehicleAudioFrame.handbrake = false;
      vehicleAudioFrame.isReversing = false;
      soundManager.updateVehicleAudio(vehicleAudioFrame);
      soundManager.updateFootsteps(dt, false, 0, false);
    } else {
      for (const vc of vehicleControllers) {
        vc.update(dt, null);
      }
      if (playerController) {
        // 5-F2 / 5-KONBINI2 / HOME-07B: 自販機・コンビニエナジードリンク・自宅シャワーリフレッシュバフ中は徒歩・ダッシュ速度アップ
        playerController.setSpeedMultiplier(
          Math.max(
            streetLifeSystem.getPlayerSpeedMultiplier(),
            konbiniShopSystem.getPlayerSpeedMultiplier(),
            homeGarageSystem.getPlayerSpeedMultiplier(),
            islandFishingFoodBuff?.dashSpeedMultiplier ?? 1.0,
          ),
        );
        if (!streetInputConsumed) {
          playerController.update(dt, input, tpsCamera.getYaw());
        }
        playerController.getPosition(playerPos);
      }
      focusPos.copy(playerPos);

      const groundY = collisionWorld.getGroundHeightAtY(
        playerPos.x,
        playerPos.z,
        playerPos.y,
      );
      tpsCamera.update(dt, playerPos, groundY);

      const nextNearby =
        playerController !== null
          ? findNearestEnterableVehicle(playerPos)
          : null;
      const nextCanEnter = nextNearby !== null;
      if (
        canEnterVehicle !== nextCanEnter ||
        canExitVehicle !== false ||
        nearbyVehicle !== nextNearby
      ) {
        canEnterVehicle = nextCanEnter;
        canExitVehicle = false;
        nearbyVehicle = nextNearby;
        modeOrPromptChanged = true;
      }

      // 3-D: 降車時はエンジン音を滑らかに停止し、徒歩の足音＆着地音を連動
      vehicleAudioFrame.isDriving = false;
      vehicleAudioFrame.speedKmh = 0;
      vehicleAudioFrame.throttle = 0;
      vehicleAudioFrame.brake = 0;
      vehicleAudioFrame.handbrake = false;
      vehicleAudioFrame.isReversing = false;
      soundManager.updateVehicleAudio(vehicleAudioFrame);

      if (playerController) {
        const landingSpeed = playerController.consumeLandingSpeed();
        if (landingSpeed > 0) {
          soundManager.playLanding(landingSpeed);
          if (rainPuddles.samplePuddleAt(playerPos.x, playerPos.z, puddleSampleScratch)) {
            rainPuddles.emitFootSplash(
              playerPos.x,
              puddleSampleScratch.surfaceY,
              playerPos.z,
              Math.max(2.4, landingSpeed * 0.6),
              true,
            );
            soundManager.playFootPuddleSplash(
              Math.min(1, landingSpeed / 7.2),
              true,
            );
          }
        }
        const footSpeed = playerController.getHorizontalSpeed();
        const isRunningNow = playerController.getLocomotionState() === 'run';
        const steppedNow = soundManager.updateFootsteps(
          dt,
          playerController.getIsGrounded(),
          footSpeed,
          isRunningNow,
          homeUpdateScratch.isShoesOff,
          konbiniNorthScratch.isInsideKonbini,
        );
        if (
          steppedNow &&
          rainPuddles.samplePuddleAt(playerPos.x, playerPos.z, puddleSampleScratch)
        ) {
          rainPuddles.emitFootSplash(
            playerPos.x,
            puddleSampleScratch.surfaceY,
            playerPos.z,
            footSpeed,
            false,
          );
          soundManager.playFootPuddleSplash(
            0.55 + puddleSampleScratch.depth01 * 0.45,
            isRunningNow,
          );
        }
      }
    }

    // 5-B / 5-B2: 全運転可能車両の5段階ダメージ演出（白煙・黒煙・火花・オイル漏れ・ライト点滅・発火警告・大爆発・跳ね上がり着地・炎上継続・自動リスポーン）
    const rainAmountNow = weatherController?.getRainAmount() ?? 0;
    let bestFireScore = 0;
    let bestFireIntensity = 0;
    let bestFireX = 0;
    let bestFireY = -50;
    let bestFireZ = 0;

    for (let i = 0; i < vehicleControllers.length; i += 1) {
      const vc = vehicleControllers[i];
      const wasActive = controlMode === 'vehicle' && activeVehicle === vc;
      vc.updateDamageLifecycle(dt, damageEffects, rainAmountNow, damageTickScratch);

      if (damageTickScratch.fireLightIntensity > 0.01) {
        const fDist = Math.hypot(
          damageTickScratch.fireLightX - focusPos.x,
          damageTickScratch.fireLightZ - focusPos.z,
        );
        const score = damageTickScratch.fireLightIntensity / (1 + fDist * 0.06);
        if (score > bestFireScore) {
          bestFireScore = score;
          bestFireIntensity = damageTickScratch.fireLightIntensity;
          bestFireX = damageTickScratch.fireLightX;
          bestFireY = damageTickScratch.fireLightY;
          bestFireZ = damageTickScratch.fireLightZ;
        }
      }

      if (damageTickScratch.impact && damageTickScratch.impact.hitColliderId !== 'world_boundary') {
        const imp = damageTickScratch.impact;
        const dist = Math.hypot(imp.worldX - focusPos.x, imp.worldZ - focusPos.z);
        if (wasActive || dist < 35) {
          soundManager.playVehicleImpact(imp.normalSpeed, imp.incidence, imp.damage);
        }
        if (imp.damage >= 4 || imp.normalSpeed >= 5.0) {
          // 5-F2: 大きな衝突音で周囲の歩行者が驚いて避け、ハトが飛び立つ
          pedestrianManager.notifyDisturbance(imp.worldX, imp.worldZ, 14.0);
          if ((wildlifeSystem?.triggerDisturbance(imp.worldX, imp.worldZ, 18.0) ?? 0) > 0) {
            soundManager.playPigeonFlush();
          }
        }
        if (wasActive) {
          if (imp.damage > 0) {
            tpsCamera.addShake(
              0.08 + imp.intensity01 * 0.68,
              imp.intensity01 > 0.55 ? 4.8 : 7.8,
            );
            modeOrPromptChanged = true;
          }
          // 5-C1: 一般車両への激しい衝突またはパトカーへの衝突で手配レベル上昇
          const hitId = imp.hitColliderId;
          if (hitId && policeSystem) {
            const isActivePolice = hitId.startsWith('police_patrol_');
            const isParkedPolice = hitId.startsWith('veh_thunderbolt_');
            if (isParkedPolice && imp.normalSpeed >= 2.4) {
              policeSystem.reportOffense(
                'police_collision',
                focusPos.x,
                focusPos.z,
                vc.getYaw(),
              );
              modeOrPromptChanged = true;
            } else if (
              isActivePolice &&
              (policeSystem.getWantedLevel() === 0
                ? imp.normalSpeed >= 2.2
                : imp.normalSpeed >= 5.2)
            ) {
              policeSystem.reportOffense(
                'police_collision',
                focusPos.x,
                focusPos.z,
                vc.getYaw(),
              );
              modeOrPromptChanged = true;
            } else if (
              !vc.isDamageImmune() &&
              (hitId.startsWith('traffic_ai_') ||
                hitId.startsWith('veh_') ||
                hitId.startsWith('hero_vehicle_') ||
                hitId === 'west_new_town_elise') &&
              (imp.normalSpeed >= 6.4 || imp.damage >= 8.0)
            ) {
              policeSystem.reportOffense(
                'traffic_crash',
                focusPos.x,
                focusPos.z,
                vc.getYaw(),
              );
              modeOrPromptChanged = true;
            }
          }
        }
      }

      if (damageTickScratch.fireBeep) {
        vc.getPosition(tempVehiclePos);
        const dist = Math.hypot(
          tempVehiclePos.x - focusPos.x,
          tempVehiclePos.z - focusPos.z,
        );
        if (wasActive || dist < 48) {
          soundManager.playFireWarningBeep(damageTickScratch.fireBeepUrgency);
        }
      }

      if (damageTickScratch.wreckLandedNow) {
        vc.getPosition(tempVehiclePos);
        const dist = Math.hypot(
          tempVehiclePos.x - focusPos.x,
          tempVehiclePos.z - focusPos.z,
        );
        if (dist < 42) {
          soundManager.playBlastThud(dist);
          tpsCamera.addShake(Math.max(0.08, 0.36 / (1 + dist * 0.06)), 5.4);
        }
      }

      if (damageTickScratch.explodedNow) {
        vc.getPosition(tempVehiclePos);
        const dist = Math.hypot(
          tempVehiclePos.x - focusPos.x,
          tempVehiclePos.z - focusPos.z,
        );
        soundManager.playExplosion(dist);
        pedestrianManager.notifyDisturbance(tempVehiclePos.x, tempVehiclePos.z, 24.0);
        if ((wildlifeSystem?.triggerDisturbance(tempVehiclePos.x, tempVehiclePos.z, 32.0) ?? 0) > 0) {
          soundManager.playPigeonFlush();
        }
        const shakeStr = Math.max(0.22, 1.25 / (1 + dist * 0.036));
        tpsCamera.addShake(shakeStr, 2.5);

        if (wasActive && playerController) {
          // 爆発瞬間にまだ乗車中なら自動で車外へ緊急脱出（非グロテスクな衝撃演出）
          const eject = vc.computeEmergencyEjectTransform();
          vc.setOccupied(false);
          activeVehicle = null;
          controlMode = 'foot';
          canExitVehicle = false;
          playerController.triggerEmergencyEject(
            scene,
            eject.x,
            eject.y,
            eject.z,
            eject.yaw,
            eject.dirX,
            eject.dirZ,
          );
          playerController.getPosition(playerPos);
          focusPos.copy(playerPos);
          ejectDamageFlashTimeMs = performance.now();
          showVehicleAlert(
            `緊急脱出！${vc.getDisplayName()} が爆発しました（約10秒後に近くへ自動復帰）`,
            'danger',
            4500,
          );
        } else {
          showVehicleAlert(
            `${vc.getDisplayName()} が爆発炎上しました（約10秒後に近くへ自動復帰）`,
            'info',
            4000,
          );
        }
        modeOrPromptChanged = true;
      }

      if (damageTickScratch.readyToRespawn) {
        // プレイヤーが困らないよう近くの安全な道路上へピカピカの同型車両を自動スポーン
        const dims = vc.getDimensions();
        const refX = focusPos.x;
        const refZ = focusPos.z;
        const camYaw = tpsCamera.getYaw();
        // プレイヤーの前方寄り 10m 付近の車道を優先探索し、プレイヤーの真上に重ならないよう保護
        respawnSearchPosScratch.set(
          refX + Math.sin(camYaw) * 10,
          0,
          refZ + Math.cos(camYaw) * 10,
        );
        let pose = findNearestSafeRoadPose(
          respawnSearchPosScratch.x,
          respawnSearchPosScratch.z,
          camYaw,
          dims.width,
          dims.length,
          vc.getId(),
          collisionWorld,
        );
        const distToPlayer = Math.hypot(pose.x - refX, pose.z - refZ);
        if (distToPlayer < 6.0) {
          pose = findNearestSafeRoadPose(
            pose.x + Math.sin(pose.yaw) * 12,
            pose.z + Math.cos(pose.yaw) * 12,
            pose.yaw,
            dims.width,
            dims.length,
            vc.getId(),
            collisionWorld,
          );
        }
        vc.repairAndRespawn(pose.x, pose.y, pose.z, pose.yaw, rainAmountNow);
        soundManager.playVehicleRecover();
        showVehicleAlert(
          `${vc.getDisplayName()} が近くの道路に復帰しました`,
          'success',
          3600,
        );
        modeOrPromptChanged = true;
      }
    }

    damageEffects.setWreckFireLight(bestFireX, bestFireY, bestFireZ, bestFireIntensity);
    damageEffects.update(dt, currentDpr);

    // 3-B: 交差点信号サイクル更新（青 -> 黄 -> 赤）
    trafficLights.update(dt);

    // 3-A / 3-B: AI 交通車両・AI 歩行者の相互連携更新（ゼロアロケーション）
    const footPlayerPos =
      controlMode === 'foot' && playerController ? playerPos : null;

    drivableObstacles.length = 0;
    for (let i = 0; i < vehicleControllers.length; i += 1) {
      const vc = vehicleControllers[i];
      if (vc.isGarageStored()) continue;
      vc.getPosition(tempVehiclePos);
      const dims = vc.getDimensions();
      const slot = drivableObstaclesPool[i];
      if (slot) {
        slot.id = vc.getId();
        slot.x = tempVehiclePos.x;
        slot.z = tempVehiclePos.z;
        slot.yaw = vc.getYaw();
        slot.halfW = dims.width * 0.5;
        slot.halfD = dims.length * 0.5;
        drivableObstacles.push(slot);
      }
    }

    pedestrianObstacles.length = 0;
    pedestrianManager.appendPedestrianObstacles(pedestrianObstacles);
    crowdNpcManager?.appendTrafficObstacles(pedestrianObstacles);

    trafficManager.update(
      dt,
      footPlayerPos,
      drivableObstacles,
      pedestrianObstacles,
      trafficLights,
    );

    allVehicleObstacles.length = 0;
    for (let i = 0; i < drivableObstacles.length; i += 1) {
      allVehicleObstacles.push(drivableObstacles[i]);
    }
    trafficManager.appendVehicleObstacles(allVehicleObstacles);

    // 5-C1: 歩行者への接触・衝突判定（車両接触・徒歩ダッシュ接触 → 非グロテスク転倒/回避＋警告SE＋手配上昇）
    const actorSpeedMs =
      controlMode === 'vehicle' && activeVehicle
        ? activeVehicle.getSpeed()
        : (playerController?.getHorizontalSpeed() ?? 0);
    const actorYaw =
      controlMode === 'vehicle' && activeVehicle
        ? activeVehicle.getYaw()
        : (playerController?.getYaw() ?? 0);
    const activeVehDims =
      controlMode === 'vehicle' && activeVehicle
        ? activeVehicle.getDimensions()
        : null;

    if (
      pedestrianManager.checkPlayerAndVehicleHits(
        focusPos.x,
        focusPos.z,
        actorSpeedMs,
        actorYaw,
        controlMode === 'vehicle',
        activeVehDims ? activeVehDims.width * 0.5 : 0.4,
        activeVehDims ? activeVehDims.length * 0.5 : 0.4,
        pedHitScratch,
      )
    ) {
      soundManager.playPedestrianAlert();
      policeSystem?.reportOffense(
        'pedestrian_hit',
        focusPos.x,
        focusPos.z,
        actorYaw,
      );
      modeOrPromptChanged = true;
    }

    // 5-C1: 警察追跡AI・視線/捜索カウント・確保判定を更新し、歩行者障害物一覧へも反映
    if (policeSystem) {
      policeSystem.update({
        dt,
        playerX: focusPos.x,
        playerY: focusPos.y,
        playerZ: focusPos.z,
        playerSpeedMs: actorSpeedMs,
        playerYaw: actorYaw,
        isDriving: controlMode === 'vehicle',
        activeVehicleId: activeVehicle?.getId() ?? null,
        otherObstacles: allVehicleObstacles,
      });
      policeSystem.appendVehicleObstacles(allVehicleObstacles);
      policeSystem.fillAudioSnapshot(policeAudioScratch);
      soundManager.updatePoliceSiren(
        dt,
        policeAudioScratch.sirenActive,
        policeAudioScratch.nearestDistanceMeters,
        policeAudioScratch.urgency01,
        policeAudioScratch.closingSpeedMs,
        policeAudioScratch.activeCruiserCount,
      );
    }

    // PHASE 6-IMPACT1: 倒壊・復元アニメーション中の街具のみ軽量更新（通常時は即リターン）
    propImpactSystem.update(dt, focusPos.x, focusPos.z, allVehicleObstacles);

    pedestrianManager.update(
      dt,
      footPlayerPos,
      allVehicleObstacles,
      trafficLights,
      actorSpeedMs,
      rainAmountNow,
      focusPos,
      camera,
      timeOfDayController?.getMode() ?? 'day',
      timeOfDayController?.getNightFactor() ?? 0,
      streetLifeSystem.getActiveBench()?.id ?? null,
    );
    pedestrianStatus.activePoolCount = pedestrianManager.getStatus().activePoolCount;

    // 5-F2: 散歩する犬AI（距離カリング・車/プレイヤー回避）＆ 空の鳥・公園ハト（接近で飛び立ち）
    if (dogSystem) {
      dogSystem.setDpr(currentDpr);
      dogSystem.update(
        dt,
        footPlayerPos,
        actorSpeedMs,
        controlMode === 'vehicle',
        allVehicleObstacles,
        focusPos,
      );
    }
    if (wildlifeSystem) {
      wildlifeSystem.update(
        dt,
        timeOfDayController?.getMode() ?? 'day',
        footPlayerPos,
        actorSpeedMs,
        allVehicleObstacles,
        focusPos,
        wildlifeTickScratch,
      );
      if (wildlifeTickScratch.pigeonsFlushedCount > 0) {
        soundManager.playPigeonFlush();
      }
    }

    // 5-F2 / 5-F3c-2: 街歩き寄り道（犬なで/自販機/ベンチ）＆さくら公園遊具のプロンプト・排他更新
    const isPlayingPlaygroundNow = playgroundPlaySystem.isPlaying();
    const isHomeLifeBusyNow =
      homeGarageSystem.isSittingOnHomeSeat() ||
      homeGarageSystem.isShowerActive();
    const isOnFootNow =
      controlMode === 'foot' && playerController !== null && !isPlayingPlaygroundNow;
    const canTriggerPlayground =
      isOnFootNow &&
      playerController !== null &&
      playerController.getIsGrounded() &&
      !streetLifeSystem.isSittingOnBench() &&
      !isHomeLifeBusyNow;
    if (
      playgroundPlaySystem.updateProximity(
        canTriggerPlayground,
        playerPos.x,
        playerPos.z,
      )
    ) {
      modeOrPromptChanged = true;
    }

    // PHASE 5-NPC3a: 徒歩時の最寄り会話可能市民NPC検知（2.8m以内・毎フレーム新規確保ゼロ）
    const canDetectTalkNpc =
      isOnFootNow &&
      !isHomeUiBlocking &&
      !streetLifeSystem.isSittingOnBench() &&
      !isHomeLifeBusyNow &&
      !npcDialogueSession.isActive();
    if (canDetectTalkNpc) {
      pedestrianManager.findNearestTalkableCitizen(
        playerPos.x,
        playerPos.z,
        NPC_TALK_RANGE_METERS,
        nearbyTalkableCitizenScratch,
      );
    } else {
      nearbyTalkableCitizenScratch.found = false;
      nearbyTalkableCitizenScratch.npcId = '';
      nearbyTalkableCitizenScratch.npcKind = 'citizen';
      nearbyTalkableCitizenScratch.distanceMeters = Infinity;
    }
    const curNearbyTalkNpcId = nearbyTalkableCitizenScratch.found
      ? nearbyTalkableCitizenScratch.npcId
      : null;
    if (curNearbyTalkNpcId !== lastNearbyTalkNpcId) {
      lastNearbyTalkNpcId = curNearbyTalkNpcId;
      modeOrPromptChanged = true;
    }

    const nearestDog =
      isOnFootNow &&
      dogSystem &&
      !streetLifeSystem.isSittingOnBench() &&
      !isHomeLifeBusyNow
        ? dogSystem.findPettableDog(playerPos.x, playerPos.z)
        : null;
    const streetTick = streetLifeSystem.update(
      dt,
      isOnFootNow && !isHomeLifeBusyNow,
      playerPos.x,
      playerPos.z,
      walletSystem.getBalance(),
      nearestDog,
    );
    if (streetTick.discoveredSpot) {
      walletSystem.addBonus(SCENIC_DISCOVERY_REWARD_YEN);
      soundManager.playScenicDiscovery();
      modeOrPromptChanged = true;
    }
    if (streetTick.stateChanged) {
      modeOrPromptChanged = true;
    }

    // 5-HOME3: 2階建て高級和モダン自宅（28m内装距離カリング・自動5扉＆シャッター・靴脱ぎ・TV放映・水道・冷蔵庫・トイレ・2F浴室）＆ベッド/マイガレージ状態更新
    tvLiveCtxScratch.timeOfDay = timeOfDayController?.getMode() ?? 'day';
    tvLiveCtxScratch.weather = weatherController?.getMode() ?? 'sunny';
    tvLiveCtxScratch.walletBalance = walletSystem.getBalance();
    tvLiveCtxScratch.kuroshioCompleted =
      kuroshioMysterySave.stage === 'completed';
    playerHome.update(
      dt,
      playerPos.x,
      playerPos.y,
      playerPos.z,
      isOnFootNow,
      focusPos.x,
      focusPos.z,
      camera.position.x,
      camera.position.z,
      canOpenGarageShutter,
      tvLiveCtxScratch,
      homeUpdateScratch,
    );
    soundManager.updateHomeWaterAudio(
      homeUpdateScratch.faucetAudioLevel,
      homeUpdateScratch.showerAudioLevel,
    );
    if (homeUpdateScratch.shoesTransition === 'took_off') {
      soundManager.playShoeChange(true);
      homeGarageSystem.showToast(
        '👟 玄関で靴を脱ぎました',
        '室内は靴下・スリッパの静かな足音になります',
        'save',
        2200,
      );
      modeOrPromptChanged = true;
    } else if (homeUpdateScratch.shoesTransition === 'put_on') {
      soundManager.playShoeChange(false);
      homeGarageSystem.showToast('👟 靴を履きました', null, 'save', 1800);
      modeOrPromptChanged = true;
    }
    // 5-KONBINI1 / 5-KONBINI2 / 5-KONBINI3a: 北通りコンビニ（28m内装距離カリング・自動ドア開閉・店員反応・3棚＆レジ＆ATM近接・未精算持ち出し監視）
    japaneseLandmarks.updateKonbiniNorth(
      dt,
      now,
      playerPos.x,
      playerPos.z,
      isOnFootNow,
      focusPos.x,
      focusPos.z,
      camera.position.x,
      camera.position.z,
      true,
      konbiniNorthScratch,
      konbiniShopSystem.isUnpaidAlertActive(),
    );
    if (konbiniNorthScratch.enteredThisFrame) {
      soundManager.playKonbiniChime();
    }
    const canInteractKonbiniBase =
      appScreenMode === 'playing' &&
      isOnFootNow &&
      !arrestCinematic?.isActive() &&
      !homeGarageSystem.isModalOpen() &&
      !missionLoopSystem.isModalOpen() &&
      !npcDialogueSession.isActive() &&
      !isPlayingPlaygroundNow &&
      !streetLifeSystem.isSittingOnBench() &&
      !homeGarageSystem.isSittingOnHomeSeat() &&
      !homeGarageSystem.isShowerActive();
    const canUseAtmNow =
      canInteractKonbiniBase &&
      konbiniNorthScratch.isNearAtm &&
      !konbiniShopSystem.isModalOpen();
    if (bankSystem.setCanUseAtm(canUseAtmNow)) {
      modeOrPromptChanged = true;
    }
    const canOpenShopNow =
      canInteractKonbiniBase &&
      konbiniNorthScratch.isNearShop &&
      !bankSystem.isModalOpen();
    if (konbiniShopSystem.setCanOpenShop(canOpenShopNow)) {
      modeOrPromptChanged = true;
    }
    const nearbyShelfZoneNow =
      canInteractKonbiniBase &&
      !bankSystem.isModalOpen() &&
      !konbiniNorthScratch.isNearAtm &&
      !konbiniNorthScratch.isNearShop
        ? konbiniNorthScratch.nearbyShelfZoneId
        : null;
    if (konbiniShopSystem.setNearbyShelfZone(nearbyShelfZoneNow)) {
      modeOrPromptChanged = true;
    }
    const unpaidEvent = konbiniShopSystem.updateUnpaidExitMonitor(
      dt,
      now,
      konbiniNorthScratch.isInsideKonbini,
      playerPos.x,
      playerPos.z,
      appScreenMode === 'playing' && isOnFootNow && !arrestCinematic?.isActive(),
      KONBINI_NORTH_METRICS.doorCenterWorld.x,
      KONBINI_NORTH_METRICS.doorCenterWorld.z,
    );
    if (unpaidEvent === 'warning_started') {
      soundManager.playKonbiniAlertSe('clerk_stop');
      modeOrPromptChanged = true;
    } else if (unpaidEvent === 'warning_tick') {
      modeOrPromptChanged = true;
    } else if (unpaidEvent === 'returned_inside') {
      soundManager.playKonbiniRegisterSe('tap');
      modeOrPromptChanged = true;
    } else if (unpaidEvent === 'reported_escape') {
      soundManager.playKonbiniAlertSe('police_report');
      const playerYawNow = playerController ? playerController.getYaw() : 0;
      const wantedUp = policeSystem
        ? policeSystem.reportOffense(
            'konbini_shoplifting',
            playerPos.x,
            playerPos.z,
            playerYawNow,
          )
        : false;
      if (!wantedUp) {
        showPoliceAlert(
          '🚨 未精算のまま逃げたため、店員が警察に通報しました！',
          'wanted',
          5200,
        );
      }
      modeOrPromptChanged = true;
    }
    if (konbiniShopSystem.tick(dt, now)) {
      modeOrPromptChanged = true;
    }
    if (homeUpdateScratch.isInsideHome && controlMode === 'foot') {
      tpsCamera.setIndoorConstraint(
        true,
        2.35,
        homeUpdateScratch.indoorCeilingY,
      );
    } else if (homeUpdateScratch.isInsideGarage) {
      tpsCamera.setIndoorConstraint(
        true,
        controlMode === 'vehicle' ? 3.85 : 2.75,
        homeUpdateScratch.indoorCeilingY,
      );
    } else if (konbiniNorthScratch.isInsideKonbini && controlMode === 'foot') {
      tpsCamera.setIndoorConstraint(
        true,
        2.35,
        konbiniNorthScratch.indoorCeilingY,
      );
    } else {
      tpsCamera.setIndoorConstraint(false);
    }
    const homeTick = homeGarageSystem.update(
      dt,
      homeUpdateScratch,
      isOnFootNow,
      controlMode === 'vehicle',
      activeVehicle,
      vehicleControllers,
      streetLifeSystem.isSittingOnBench() || isPlayingPlaygroundNow,
      {
        timeOfDay: timeOfDayController?.getMode() ?? 'day',
        weather: weatherController?.getMode() ?? 'sunny',
        totalCoinsCollected: coinSystem.getStatus().totalCollected,
        onSetTimeOfDayImmediate: applyImmediateTimeOfDay,
        onPlaySaveChime: () => soundManager.playSaveChime(),
      },
    );
    canOpenGarageShutter = homeTick.canOpenGarageShutter;
    playerHome.setShowerSequenceState(
      homeGarageSystem.isShowerActive(),
      homeTick.showerIntensity01,
    );
    playerHome.setClosetModalOpen(homeGarageSystem.isClosetModalOpen());
    if (homeTick.showerJustCompleted) {
      playerWetnessController?.dryImmediately();
      soundManager.playHomeShowerComplete();
      if (playerController) {
        tpsCamera.alignBehind(playerController.getYaw());
      }
      modeOrPromptChanged = true;
    }
    if (homeTick.stateChanged) {
      modeOrPromptChanged = true;
    }

    // 4-B / 5-C1: コイン収集 & 所持金加算 & タイムアタック更新（ゼロアロケーション）＋専用効果音連動
    const collectedCoins = coinSystem.update(
      dt,
      focusPos.x,
      focusPos.z,
      controlMode === 'vehicle',
    );
    if (collectedCoins > 0) {
      walletSystem.addCoinsReward(collectedCoins);
      soundManager.playCoinCollect();
      modeOrPromptChanged = true;
    }

    let taEvent = timeAttackSystem.update(dt, focusPos.x, focusPos.z);
    // 5-LOOP1: 配達／バス運行ミッション中は START ゲート自動通過でのタイムアタック開始を抑止（相互排他・ミッション優先）
    if (taEvent === 'start' && missionLoopSystem.isActive()) {
      timeAttackSystem.abort();
      taEvent = 'none';
    }
    if (taEvent !== 'none') {
      if (taEvent === 'start') {
        soundManager.playCheckpointPass(true);
      } else if (taEvent === 'checkpoint') {
        soundManager.playCheckpointPass(false);
      } else if (taEvent === 'goal_record') {
        soundManager.playTimeAttackGoal(true);
      } else if (taEvent === 'goal') {
        soundManager.playTimeAttackGoal(false);
      }
      // 5-LOOP1: タイムアタック完走 → ウォレット報酬・ベスト記録・シティランク連携（イベント時のみ）
      if (taEvent === 'goal' || taEvent === 'goal_record') {
        const taStatusNow = timeAttackSystem.getStatus();
        if (taStatusNow.lastClearTimeMs !== null) {
          const taReward = missionLoopSystem.recordTimeAttackClear(
            taStatusNow.lastClearTimeMs,
            taEvent === 'goal_record',
            walletSystem,
          );
          if (taReward.rankedUp) {
            soundManager.playUnlockPurchase();
          }
          persistMissionProgressNow();
        }
      }
      modeOrPromptChanged = true;
    }

    // 5-LOOP1: 統合ミッション（配達・バス運行）更新（ゼロアロケーション・レイキャスト 0）
    const missionTick = missionLoopSystem.update(
      dt,
      focusPos.x,
      focusPos.z,
      controlMode === 'vehicle',
      activeVehicle,
      vehicleControllers,
      walletSystem,
      missionTickScratch,
    );
    if (missionTick.event !== 'none') {
      switch (missionTick.event) {
        case 'bus_boarded':
          soundManager.playMissionStart();
          break;
        case 'delivery_checkpoint':
          soundManager.playCheckpointPass(false);
          break;
        case 'bus_stop_complete':
          soundManager.playBusStopChime();
          break;
        case 'delivery_complete':
        case 'bus_complete':
          soundManager.playTimeAttackGoal(missionTick.rankedUp);
          break;
        case 'mission_timeout':
          soundManager.playPedestrianAlert();
          break;
        default:
          break;
      }
      if (missionTick.rewardYen > 0 || missionTick.event === 'mission_timeout') {
        persistMissionProgressNow();
      }
      modeOrPromptChanged = true;
    } else if (missionTick.stateChanged) {
      modeOrPromptChanged = true;
    }

    // 6-TRAIN1b: 中央駅（竹芝線）自動改札・動く電車・券売機/乗車口近接判定＆トランジション進行
    const canTrainInteractCity =
      isOnFootNow &&
      !isHomeUiBlocking &&
      !streetLifeSystem.isSittingOnBench() &&
      !isHomeLifeBusyNow;
    const cityStationRuntime = cityTrainStation.update(
      dt,
      now,
      playerPos.x,
      playerPos.y,
      playerPos.z,
      trainTransitSystem.getCurrentDirectionTicketCount() > 0,
      canTrainInteractCity,
      stationUpdateCallbacks,
    );
    if (trainTransitSystem.isDepartingPhase()) {
      cityTrainStation.getTrainWorldCenter(trainCameraFocusScratch);
      camera.lookAt(trainCameraFocusScratch);
    }
    if (
      trainTransitSystem.update(
        dt,
        now,
        canTrainInteractCity,
        playerPos.x,
        playerPos.y,
        playerPos.z,
        cityTrainStation.ticketMachinePos,
        cityTrainStation.ticketGatePos,
        cityTrainStation.boardingPos,
        cityStationRuntime.trainState,
        cityStationRuntime.isGateOpen,
        trainTransitCallbacks,
      )
    ) {
      modeOrPromptChanged = true;
    }
    } // end if (activeWorldArea === 'takeshiba') else
    } // end if (!isArrestCinematicActive)

    const isVrActiveNow = Boolean(vrSessionManager?.isVrActive());

    // PHASE 6-NPC1: リアル頭身群衆NPC（元の街20体 / 竹芝18体 / しおかぜじま15体）の60FPS LOD・丸影・行動更新（VR滞在中は完全停止）
    if (crowdNpcManager && !isVrActiveNow) {
      crowdVehicleThreatsScratch.length = 0;
      if (
        activeWorldArea === 'city' &&
        controlMode === 'vehicle' &&
        activeVehicle
      ) {
        activeVehicle.getPosition(tempVehiclePos);
        const vehSpeed = activeVehicle.getSpeed();
        const vehYaw = activeVehicle.getYaw();
        const vehDims = activeVehicle.getDimensions();
        crowdPlayerVehicleThreat.x = tempVehiclePos.x;
        crowdPlayerVehicleThreat.z = tempVehiclePos.z;
        crowdPlayerVehicleThreat.vx = Math.sin(vehYaw) * vehSpeed;
        crowdPlayerVehicleThreat.vz = Math.cos(vehYaw) * vehSpeed;
        crowdPlayerVehicleThreat.speedMs = Math.abs(vehSpeed);
        crowdPlayerVehicleThreat.radius = Math.max(
          vehDims.width,
          vehDims.length,
        ) * 0.5;
        crowdVehicleThreatsScratch.push(crowdPlayerVehicleThreat);
      }
      crowdNpcManager.update({
        dt,
        camera,
        playerX: focusPos.x,
        playerZ: focusPos.z,
        getGroundY: getCrowdGroundHeight,
        vehicleThreats: crowdVehicleThreatsScratch,
        trafficLights: activeWorldArea === 'city' ? trafficLights : null,
        playerActiveBenchId: streetLifeSystem.getActiveBench()?.id ?? null,
        nightFactor: timeOfDayController?.getNightFactor() ?? 0,
      });
      if (activeWorldArea === 'city') {
        pedestrianStatus.activePoolCount =
          pedestrianManager.getStatus().activePoolCount +
          crowdNpcManager.getStatus().visibleCount;
      }
    }

    // PHASE 6-BUDDY1 / PHASE 7-ZF1: 近未来AI相棒ドローン「カッチョ」全エリア・VR空間同行更新
    if (buddyManager) {
      const buddyCamExclusive =
        isTitleMode ||
        isArrestCinematicActive ||
        islandBinocularsActive ||
        trainTransitSystem.isCabinViewActive() ||
        baysideCruiseSystem.isCruiseActive() ||
        kuroshioUnlockCinematicActive ||
        kuroshioTvNewsOpen ||
        kuroshioNewspaperOpen;
      const buddyWatercraftActive =
        !isVrActiveNow && activeWorldArea === 'island' && islandWatercraftSim.active;
      const buddyFishingActive =
        !isVrActiveNow && activeWorldArea === 'island' && islandFishingSim.active;
      const buddyMode: BuddyActivityMode = buddyCamExclusive
        ? 'camera_exclusive'
        : buddyWatercraftActive
          ? 'watercraft'
          : buddyFishingActive
            ? 'fishing'
            : !isVrActiveNow && controlMode === 'vehicle' && activeVehicle !== null
              ? 'vehicle'
              : !isVrActiveNow &&
                  (streetLifeSystem.isSittingOnBench() ||
                    homeGarageSystem.isSittingOnHomeSeat())
                ? 'bench'
                : 'foot';
      let bpX = focusPos.x;
      let bpY = focusPos.y;
      let bpZ = focusPos.z;
      let bpYaw = playerController?.getYaw() ?? 0;
      let bpSpeed = playerController?.getTelemetry().speed ?? 0;
      if (buddyWatercraftActive) {
        bpX = islandWatercraftSim.x;
        bpY = islandWatercraftSim.y;
        bpZ = islandWatercraftSim.z;
        bpYaw = islandWatercraftSim.yaw;
        bpSpeed = Math.abs(islandWatercraftSim.forwardSpeed);
      } else if (!isVrActiveNow && controlMode === 'vehicle' && activeVehicle) {
        activeVehicle.getPosition(tempVehiclePos);
        bpX = tempVehiclePos.x;
        bpY = tempVehiclePos.y;
        bpZ = tempVehiclePos.z;
        bpYaw = activeVehicle.getYaw();
        bpSpeed = Math.abs(activeVehicle.getSpeed());
      } else if (playerController) {
        playerController.getPosition(playerPos);
        bpX = playerPos.x;
        bpY = playerPos.y;
        bpZ = playerPos.z;
      }
      const buddyGroundY = isVrActiveNow
        ? 0
        : buddyWatercraftActive
          ? ISLAND_WATER_Y
          : getCrowdGroundHeight(bpX, bpZ);
      const buddyFishingYaw = buddyFishingActive
        ? findFishingSpotDef(islandFishingSim.spotId).facingYaw +
          islandFishingSim.aimYawOffset * 0.55
        : undefined;
      if (
        buddyManager.update({
          dt,
          camera,
          mode: buddyMode,
          area: activeWorldArea,
          timeOfDay: timeOfDayController?.getMode() ?? 'day',
          weather: isVrActiveNow ? 'sunny' : (weatherController?.getMode() ?? 'sunny'),
          playerX: bpX,
          playerY: bpY,
          playerZ: bpZ,
          playerYaw: bpYaw,
          playerSpeedMs: bpSpeed,
          groundY: buddyGroundY,
          waterY:
            !isVrActiveNow && activeWorldArea === 'island'
              ? ISLAND_WATER_Y
              : undefined,
          isInsideHome:
            !isVrActiveNow &&
            activeWorldArea === 'city' &&
            homeUpdateScratch.isInsideHome,
          sharkWarningLevel: buddyWatercraftActive
            ? islandWatercraftSim.sharkWarningLevel
            : 0,
          treasureSensorBand:
            !isVrActiveNow && activeWorldArea === 'island'
              ? islandTreasureSensorBand
              : 'idle',
          kuroshioStage: kuroshioMysterySave.stage,
          fishingAimYaw: buddyFishingYaw,
          getGroundY: isVrActiveNow ? () => 0 : getCrowdGroundHeight,
        })
      ) {
        modeOrPromptChanged = true;
      }
    }

    if (!isVrActiveNow) {
    if (activeWorldArea !== 'takeshiba') {
      if (vrSessionManager?.updateNearbyReception(false, 0, 0)) {
        modeOrPromptChanged = true;
      }
    }

    // 5-F1: さくら中央公園の噴水（水面波紋UVスクロール・水流・しぶきパーティクル）および距離減衰水音（市街地滞在時のみ更新）
    const fountainRainAmount = weatherController?.getRainAmount() ?? 0;
    if (activeWorldArea === 'city') {
      cityKuroshioNewsBoard.update(dt, true);
      cityVrPromoBoard?.update(dt, true);
      const cityBoardNear =
        controlMode === 'foot' && !isArrestCinematicActive
          ? findNearbyWorldKuroshioBoard(
              'city',
              kuroshioMysterySave.stage,
              playerPos.x,
              playerPos.z,
            )
          : { kind: 'none' as const, label: '', verb: '', distanceMeters: Infinity };
      if (
        kuroshioNearbyKind !== cityBoardNear.kind ||
        kuroshioNearbyLabel !== cityBoardNear.label
      ) {
        kuroshioNearbyKind = cityBoardNear.kind;
        kuroshioNearbyLabel = cityBoardNear.label;
        kuroshioNearbyVerb = cityBoardNear.verb;
        modeOrPromptChanged = true;
      }
      expandedWorld.update(dt, fountainRainAmount);
      const fountainCenter = expandedWorld.getFountainCenter();
      const fountainDist = Math.hypot(
        focusPos.x - fountainCenter.x,
        focusPos.z - fountainCenter.z,
      );
      soundManager.updateFountainAudio(fountainDist);
      // 5-F2: 時間帯連動の環境音（昼:小鳥 / 夕方:カラス「カー、カー」 / 夜:虫の声）
      soundManager.updateAmbientWildlife(
        dt,
        timeOfDayController?.getMode() ?? 'day',
        fountainRainAmount,
        fountainDist < 42,
      );
    } else {
      soundManager.updateFountainAudio(999);
      // 竹芝エリア滞在中は港の波音＆カモメ環境音を優先し、市街地の小鳥・カラス再生を控える
    }

    // 3-G / 5-A: 天候・時間帯トランジション・雨粒・濡れた路面・街灯・信号・建物窓・車両ライト更新
    if (timeOfDayController) {
      weatherController?.update(dt, camera, timeOfDayController.getNightFactor());
      timeOfDayController.update(
        dt,
        camera.position,
        weatherController?.getLightingModifier() ?? null,
      );
      const nightFactor = timeOfDayController.getNightFactor();
      const headlightFactor = timeOfDayController.getHeadlightFactor();
      const currentRainAmount = weatherController?.getRainAmount() ?? 0;
      const sunsetFactor =
        timeOfDayController.getMode() === 'sunset' ? Math.max(0, 1 - nightFactor) : 0;

      // 5-F3a: 地面の水たまり（市街地滞在時のみ更新）
      if (activeWorldArea === 'city') {
        rainPuddles.update(dt, currentRainAmount, nightFactor, sunsetFactor);
      }
      const isClosedCar =
        activeWorldArea === 'city' &&
        !isTitleMode &&
        controlMode === 'vehicle' &&
        activeVehicle !== null &&
        !isTwoWheeledVehicle(activeVehicle.getType());
      const isShelteredIndoorAudio =
        activeWorldArea === 'city' &&
        !isTitleMode &&
        !isArrestCinematicActive &&
        (isClosedCar ||
          (controlMode === 'foot' &&
            (homeUpdateScratch.isInsideHome ||
              konbiniNorthScratch.isInsideKonbini)));
      // 5-WTH1 / 5-KONBINI1: 雨強度（小雨/本降り連続遷移）＆車内／屋内（自宅・コンビニ）こもりフィルタ連動の雨音更新
      soundManager.updateRainAudio(currentRainAmount, isShelteredIndoorAudio);
      // 5-F3a: プレイヤー濡れ表現（屋外/二輪雨天で濡れ上昇、晴/曇/霧・屋根下・四輪車内で乾燥＋しずく）
      if (playerWetnessController && !isTitleMode) {
        const isPlayerVisible =
          controlMode === 'foot' ||
          (controlMode === 'vehicle' &&
            activeVehicle !== null &&
            isTwoWheeledVehicle(activeVehicle.getType()));
        playerWetnessController.update(
          dt,
          currentRainAmount,
          controlMode === 'vehicle' ? focusPos : playerPos,
          isClosedCar,
          isPlayerVisible,
          nightFactor,
        );
      }

      if (activeWorldArea === 'city') {
        streetLights.setNightFactor(nightFactor);
        streetLights.updateNearestLights(focusPos.x, focusPos.z);
        trafficLights.setNightFactor(nightFactor);
        cityBuilder.setNightFactor(nightFactor);
        expandedWorld.setNightFactor(nightFactor);
        japaneseProps.setNightFactor(nightFactor);
        cityLotExteriors.setNightFactor(nightFactor);
        japaneseLandmarks.setNightFactor(nightFactor);
        playerHome.setNightFactor(nightFactor);
        cityKuroshioNewsBoard.setNightFactor(nightFactor);
        cityVrPromoBoard?.setNightFactor(nightFactor);
        cityTrainStation.setNightFactor(nightFactor);
        timeOfDayController.getFogColor(fujiFogScratch);
        japaneseLandmarks.updateAtmosphere(
          fujiFogScratch,
          nightFactor,
          weatherController?.getLightingModifier() ?? null,
        );
        groundDetails?.setLightingState(
          nightFactor,
          currentRainAmount,
        );
        g2Enhancements.setNightFactor(nightFactor);
        westNewTown.setNightFactor(nightFactor);
        eastJapanStreet.setNightFactor(nightFactor);
        coinSystem.setNightFactor(nightFactor);
        trafficManager.setLightsIntensity(headlightFactor);
        policeSystem?.setLightingFactors(nightFactor, headlightFactor);
        for (let i = 0; i < vehicleControllers.length; i += 1) {
          vehicleControllers[i].setLightsIntensity(headlightFactor);
        }
      } else if (activeWorldArea === 'island') {
        islandArea?.setNightFactor(nightFactor);
        syncTakeshibaOceanAtmosphere();
      } else {
        takeshibaArea?.setNightFactor(nightFactor);
        syncTakeshibaOceanAtmosphere();
      }

      if (
        !isTitleMode &&
        !isArrestCinematicActive &&
        controlMode === 'vehicle' &&
        activeVehicle &&
        headlightFactor > 0.01
      ) {
        const spotMul = activeVehicle.getHeadlightSpotMultiplier();
        if (spotMul > 0.02) {
          const dims = activeVehicle.getDimensions();
          const isBicycle = activeVehicle.isBicycle();
          const isBike = activeVehicle.getType() === 'bike';
          const bodyGroup = activeVehicle.getBodyGroup();
          bodyGroup.updateMatrixWorld();

          headlightOriginScratch.set(
            0,
            isBicycle
              ? dims.height * 0.92
              : isBike
                ? dims.height * 0.65
                : dims.height * 0.45,
            isBicycle
              ? dims.length * 0.25
              : isBike
                ? dims.length * 0.42
                : dims.length * 0.49,
          );
          bodyGroup.localToWorld(headlightOriginScratch);

          headlightTargetScratch.set(
            0,
            0.25,
            dims.length * 0.5 + (isBicycle ? 14 : isBike ? 22 : 28),
          );
          bodyGroup.localToWorld(headlightTargetScratch);

          playerHeadlightSpot.position.copy(headlightOriginScratch);
          playerHeadlightSpot.target.position.copy(headlightTargetScratch);
          playerHeadlightSpot.target.updateMatrixWorld();
          playerHeadlightSpot.intensity =
            headlightFactor * spotMul * (isBicycle ? 32 : isBike ? 68 : 96);
        } else {
          playerHeadlightSpot.intensity = 0;
        }
      } else {
        playerHeadlightSpot.intensity = 0;
      }

      timeOfDayController.getSunOffset(sunOffsetScratch);
    }
    } // end if (!isVrActiveNow)

    if (trainTransitSystem.isCabinViewActive() && trainCabinView.isActive()) {
      trainCabinView.update(
        dt,
        trainTransitSystem.getCabinProgress01(),
        timeOfDayController?.getMode() ?? 'day',
      );
      soundManager.updateTrainCabinAudio(dt, true);
      trainCabinView.render(renderer);
    } else {
      soundManager.updateTrainCabinAudio(dt, false);
      // リアルタイムシャドウカメラを操作対象（プレイヤーまたは運転中の車両）周囲へ追従させる
      dirLight.position.set(
        focusPos.x + sunOffsetScratch.x,
        focusPos.y + sunOffsetScratch.y,
        focusPos.z + sunOffsetScratch.z,
      );
      dirLight.target.position.copy(focusPos);
      dirLight.target.updateMatrixWorld();

      renderer.render(scene, camera);
    }

    frameCount += 1;
    const fpsElapsed = now - lastFpsTime;
    if (fpsElapsed >= 500) {
      currentFps = Math.round((frameCount * 1000) / fpsElapsed);
      frameCount = 0;
      lastFpsTime = now;

      // M1 iPad Air 最適化: 選択中の画質プリセット範囲内で負荷に応じた動的 DPR 調整
      if (now - lastDprAdjustTime >= 2500 && currentFps > 0) {
        const qSpec = QUALITY_PRESET_SPECS[currentSettings.qualityPreset];
        const nativeCap = Math.min(
          window.devicePixelRatio || 1,
          qSpec.maxDpr,
        );
        if (currentFps < RENDER_CONFIG.targetFps - 2 && currentDpr > qSpec.minDpr) {
          currentDpr = Math.max(qSpec.minDpr, Number((currentDpr - 0.1).toFixed(2)));
          rendererBundle.setDpr(currentDpr, qSpec.minDpr, qSpec.maxDpr);
          syncLightingAndTone();
          lastDprAdjustTime = now;
        } else if (
          currentFps >= RENDER_CONFIG.idealFps - 4 &&
          currentDpr < nativeCap
        ) {
          currentDpr = Math.min(nativeCap, Number((currentDpr + 0.05).toFixed(2)));
          rendererBundle.setDpr(currentDpr, qSpec.minDpr, qSpec.maxDpr);
          syncLightingAndTone();
          lastDprAdjustTime = now;
        }
      }
    }

    const hudInterval =
      arrestCinematic?.isActive()
        ? 33
        : timeAttackSystem.isRunning()
          ? 75
          : controlMode === 'vehicle' ||
              (policeSystem?.getWantedLevel() ?? 0) > 0 ||
              missionLoopSystem.isActive() ||
              baysideCruiseSystem.isCruiseActive()
            ? 100
            : 250;
    if (modeOrPromptChanged || now - lastHudUpdateTime >= hudInterval) {
      lastHudUpdateTime = now;
      emitStatus();
    }
  };

  rafId = requestAnimationFrame(animate);

  const minimapTrafficScratch: TrafficObstacle[] = [];
  const minimapPosScratch = new THREE.Vector3();

  /** PHASE 5-LOOP1: タイムアタック再挑戦（START へワープ）。配達／バス運行ミッションとは相互排他 */
  const retryTimeAttackNow = (): void => {
    if (arrestCinematic?.isActive()) return;
    missionLoopSystem.abortForTimeAttack();
    missionLoopSystem.closeModal();
    bankSystem.closeModal();
    konbiniShopSystem.clearTransientSessionState();
    japaneseLandmarks.resetKonbiniNorthState(konbiniNorthScratch);
    if (playgroundPlaySystem.isPlaying()) {
      playgroundPlaySystem.forceExit(playerController, collisionWorld);
    }
    timeAttackSystem.resetForRetry();
    if (controlMode === 'vehicle' && activeVehicle) {
      const dims = activeVehicle.getDimensions();
      const ignoreId = activeVehicle.getId();
      let targetX: number = TIME_ATTACK_RETRY_POSE.x;
      let targetZ: number = TIME_ATTACK_RETRY_POSE.z;
      const clearRadius = Math.max(1.4, Math.max(dims.width, dims.length) * 0.45);
      const offsets: readonly number[] = [0, -6, 4, -12];
      for (const dz of offsets) {
        if (collisionWorld.isPointClear(targetX, targetZ + dz, clearRadius, ignoreId)) {
          targetZ = targetZ + dz;
          break;
        }
      }
      const groundY = Math.max(0, collisionWorld.getGroundHeight(targetX, targetZ));
      activeVehicle.repairAndRespawn(
        targetX,
        groundY,
        targetZ,
        TIME_ATTACK_RETRY_POSE.yaw,
        weatherController?.getRainAmount() ?? 0,
      );
      tpsCamera.alignBehind(TIME_ATTACK_RETRY_POSE.yaw);
    } else if (playerController) {
      const groundY = Math.max(
        0,
        collisionWorld.getGroundHeight(
          TIME_ATTACK_RETRY_POSE.x,
          TIME_ATTACK_RETRY_POSE.z,
        ),
      );
      playerController.teleportTo(
        TIME_ATTACK_RETRY_POSE.x,
        groundY,
        TIME_ATTACK_RETRY_POSE.z,
        TIME_ATTACK_RETRY_POSE.yaw,
      );
      playerController.getPosition(playerPos);
      tpsCamera.alignBehind(TIME_ATTACK_RETRY_POSE.yaw);
    }
    soundManager.playVehicleRecover();
    emitStatus();
  };

  return {
    startContinueGame: () => {
      // iPadOS / iOS WebKit 向けにユーザー操作同期コールバック内で Web Audio を安全解放
      soundManager.unlock(false);
      appScreenMode = transitionAppScreenMode(appScreenMode, 'continue_game');
      hasActiveSession = true;
      inputManager.clearAllInputs();
      soundManager.setMenuAudioMode('playing');
      lastFrameTime = performance.now();
      if (pendingUrlWarpTarget !== null) {
        const urlTarget = pendingUrlWarpTarget;
        pendingUrlWarpTarget = null;
        performDebugWarpInternal(urlTarget, true);
        return;
      }
      tpsCamera.beginTransitionFromTitle(0.85);
      syncLightingAndTone();
      emitStatus();
    },
    startNewGame: () => {
      soundManager.unlock(false);
      // 既存セーブ（my3dgame.save.v1）のみを初期化し、独立設定（my3dgame.settings.v1）は完全維持
      homeGarageSystem.resetAllSaveData(buildHomeGarageActionContext());
      walletSystem.resetToInitial();
      bankSystem.resetToInitial();
      konbiniShopSystem.resetToInitial();
      trainTransitSystem.resetToInitial(true);
      baysideCruiseSystem.resetTransientState(true);
      islandTreasureState = createDefaultIslandTreasureSave();
      islandWatercraftSave = createDefaultIslandWatercraftSave();
      kuroshioMysterySave = createDefaultKuroshioMysterySave();
      buddyManager?.resetSaveData();
      if (activeWorldLinkNpcId !== null) {
        activeWorldLinkNpcId = null;
        takeshibaArea?.endNpcDialogue(null);
      }
      if (vrSessionManager) {
        if (vrSessionManager.isVrActive()) {
          vrSessionManager.exitVrToCity();
        }
        vrSessionManager.closeLobby();
        vrSessionManager.cancelGuardianModal();
        vrSessionManager.restoreSaveRecord(createDefaultZeroFrontierSave());
      }
      islandTreasureSensorEnabled = true;
      islandTreasureSensorBand = 'idle';
      islandTreasureSensorDist = null;
      islandTreasureSensorLabel = 'さがしてみよう';
      resetIslandPlayTransient();
      kuroshioNewsTickerText = null;
      kuroshioNewsTickerTimerSec = 0;
      islandArea?.setDiscoveredTreasureIds([]);
      syncKuroshioVisualsState();
      resetTrainStationsAndCabin();
      if (activeWorldArea !== 'city') {
        applyActiveAreaVisibility('city');
      }
      timeAttackSystem.resetSavedRecords();
      missionLoopSystem.resetProgression(walletSystem.getBalance());
      applySelectedPaintToAllPersonalVehicles();
      coinSystem.respawnAll();

      // プレイ中セッション状態をクリーンリセット
      closeNpcDialogueInternal(false);
      npcDialogueSession.resetHistory();
      npcDialogueSession.resetRelations();
      missionLoopSystem.abortActiveMission(true);
      missionLoopSystem.closeModal();
      homeGarageSystem.closeModal();
      playerHome.setClosetModalOpen(false);
      bankSystem.closeModal();
      bankSystem.setCanUseAtm(false);
      konbiniShopSystem.closeModal();
      konbiniShopSystem.setCanOpenShop(false);
      trainTransitSystem.closeTicketModal();
      if (playgroundPlaySystem.isPlaying()) {
        playgroundPlaySystem.forceExit(playerController, collisionWorld);
      }
      if (streetLifeSystem.isSittingOnBench()) {
        standUpFromBench();
      }
      cancelHomeShower();
      if (homeGarageSystem.isSittingOnHomeSeat()) {
        homeGarageSystem.exitHomeSeat();
      }
      applyPlayerOutfitVisual(homeGarageSystem.getSelectedOutfitId());
      policeSystem?.completeArrestResolution();

      if (controlMode === 'vehicle' && activeVehicle) {
        const wasTwoWheeled = isTwoWheeledVehicle(activeVehicle.getType());
        activeVehicle.setOccupied(false);
        activeVehicle.stopImmediately();
        activeVehicle = null;
        if (playerController) {
          if (wasTwoWheeled) {
            playerController.exitBikeRide(scene, 0, 0, 0, 0);
          } else {
            playerController.setVisible(true);
          }
        }
        controlMode = 'foot';
        canEnterVehicle = false;
        canExitVehicle = false;
        nearbyVehicle = null;
      }

      if (playerController) {
        const startY = Math.max(0, collisionWorld.getGroundHeight(0, 0));
        playerController.teleportTo(0, startY, 0, 0);
        playerController.setVisible(true);
        playerController.getPosition(playerPos);
        focusPos.copy(playerPos);
        tpsCamera.setIndoorConstraint(false);
        tpsCamera.alignBehind(0);
      }

      weatherController?.setModeImmediate('sunny');
      timeOfDayController?.setModeImmediate(
        'day',
        weatherController?.getLightingModifier() ?? null,
      );
      syncLightingAndTone();
      japaneseLandmarks.resetKonbiniNorthState(konbiniNorthScratch);
      soundManager.updateRainAudio(0, false);

      refreshTitleSaveSummary();
      appScreenMode = transitionAppScreenMode(appScreenMode, 'new_game');
      hasActiveSession = true;
      inputManager.clearAllInputs();
      soundManager.setMenuAudioMode('playing');
      lastFrameTime = performance.now();
      if (pendingUrlWarpTarget !== null) {
        const urlTarget = pendingUrlWarpTarget;
        pendingUrlWarpTarget = null;
        performDebugWarpInternal(urlTarget, true);
        return;
      }
      tpsCamera.beginTransitionFromTitle(0.85);
      emitStatus();
    },
    openPauseMenu: () => {
      if (arrestCinematic?.isActive()) return;
      if (kuroshioUnlockCinematicActive) return;
      if (trainTransitSystem.isInTransit()) return;
      if (appScreenMode !== 'playing') return;
      closeNpcDialogueInternal(false);
      homeGarageSystem.closeModal();
      playerHome.setClosetModalOpen(false);
      applyPlayerOutfitVisual(homeGarageSystem.getSelectedOutfitId());
      missionLoopSystem.closeModal();
      bankSystem.closeModal();
      konbiniShopSystem.closeModal();
      trainTransitSystem.closeTicketModal();
      resetIslandPlayTransient();
      appScreenMode = transitionAppScreenMode(appScreenMode, 'open_pause');
      inputManager.clearAllInputs();
      soundManager.setMenuAudioMode('paused');
      emitStatus();
    },
    resumeFromPause: () => {
      if (appScreenMode !== 'paused') return;
      appScreenMode = transitionAppScreenMode(appScreenMode, 'resume_game');
      inputManager.clearAllInputs();
      soundManager.setMenuAudioMode('playing');
      syncLightingAndTone();
      lastFrameTime = performance.now();
      emitStatus();
    },
    returnToTitle: () => {
      if (arrestCinematic?.isActive()) return;
      if (vrSessionManager) {
        if (vrSessionManager.isVrActive()) {
          vrSessionManager.exitVrToCity();
        }
        vrSessionManager.closeLobby();
        vrSessionManager.cancelGuardianModal();
      }
      closeNpcDialogueInternal(false);
      resetIslandPlayTransient();
      kuroshioNewsTickerText = null;
      kuroshioNewsTickerTimerSec = 0;
      cancelHomeShower();
      if (homeGarageSystem.isSittingOnHomeSeat()) {
        standUpFromHomeSeat();
      }
      homeGarageSystem.closeModal();
      playerHome.setClosetModalOpen(false);
      applyPlayerOutfitVisual(homeGarageSystem.getSelectedOutfitId());
      missionLoopSystem.closeModal();
      bankSystem.closeModal();
      bankSystem.setCanUseAtm(false);
      konbiniShopSystem.clearTransientSessionState();
      trainTransitSystem.resetToInitial(false);
      resetTrainStationsAndCabin();
      if (activeWorldArea !== 'city') {
        performTrainAreaSwitch('city', true);
      }
      japaneseLandmarks.resetKonbiniNorthState(konbiniNorthScratch);
      tpsCamera.setIndoorConstraint(false);
      appScreenMode = transitionAppScreenMode(appScreenMode, 'return_to_title');
      inputManager.clearAllInputs();
      soundManager.setMenuAudioMode('title');
      refreshTitleSaveSummary();
      tpsCamera.updateTitleLiveCamera(0, focusPos);
      syncLightingAndTone();
      lastFrameTime = performance.now();
      emitStatus();
    },
    updateSettings: (patch: Partial<Omit<GameSettingsV1, 'version'>>) => {
      const prevPractice = currentSettings.paymentPracticeMode;
      applySettingsToEngine(
        {
          ...currentSettings,
          ...patch,
          version: 1,
        },
        true,
      );
      if (
        prevPractice !== currentSettings.paymentPracticeMode &&
        homeGarageSystem.hasInitialSave()
      ) {
        homeGarageSystem.saveProgressionImmediate(
          timeOfDayController?.getMode() ?? 'day',
          weatherController?.getMode() ?? 'sunny',
          coinSystem.getStatus().totalCollected,
        );
        refreshTitleSaveSummary();
      }
      emitStatus();
    },
    triggerAtmInteract: () => {
      if (
        appScreenMode !== 'playing' ||
        controlMode !== 'foot' ||
        arrestCinematic?.isActive() ||
        homeGarageSystem.isModalOpen() ||
        homeGarageSystem.isRestFadeActive() ||
        missionLoopSystem.isModalOpen() ||
        konbiniShopSystem.isModalOpen() ||
        npcDialogueSession.isActive() ||
        playgroundPlaySystem.isPlaying() ||
        streetLifeSystem.isSittingOnBench() ||
        homeGarageSystem.isSittingOnHomeSeat() ||
        homeGarageSystem.isShowerActive() ||
        !bankSystem.canOpenAtm()
      ) {
        return;
      }
      if (bankSystem.openModal()) {
        inputManager.clearAllInputs();
        soundManager.playAtmBeep('tap');
        emitStatus();
      }
    },
    closeAtmModal: () => {
      if (bankSystem.closeModal()) {
        inputManager.clearAllInputs();
        soundManager.playAtmBeep('tap');
        emitStatus();
      }
    },
    depositToBank: (amount: number) => {
      if (!bankSystem.isModalOpen()) return;
      const res = bankSystem.deposit(amount, walletSystem);
      if (res.ok) {
        soundManager.playAtmBeep('success');
        homeGarageSystem.saveProgressionImmediate(
          timeOfDayController?.getMode() ?? 'day',
          weatherController?.getMode() ?? 'sunny',
          coinSystem.getStatus().totalCollected,
        );
        refreshTitleSaveSummary();
      } else {
        soundManager.playAtmBeep('error');
      }
      emitStatus();
    },
    withdrawFromBank: (amount: number) => {
      if (!bankSystem.isModalOpen()) return;
      const res = bankSystem.withdraw(amount, walletSystem);
      if (res.ok) {
        soundManager.playAtmBeep('success');
        homeGarageSystem.saveProgressionImmediate(
          timeOfDayController?.getMode() ?? 'day',
          weatherController?.getMode() ?? 'sunny',
          coinSystem.getStatus().totalCollected,
        );
        refreshTitleSaveSummary();
      } else {
        soundManager.playAtmBeep('error');
      }
      emitStatus();
    },
    triggerKonbiniShelfInteract: () => {
      const zoneId = konbiniShopSystem.getNearbyShelfZoneId();
      if (
        !zoneId ||
        appScreenMode !== 'playing' ||
        controlMode !== 'foot' ||
        arrestCinematic?.isActive() ||
        homeGarageSystem.isModalOpen() ||
        homeGarageSystem.isRestFadeActive() ||
        missionLoopSystem.isModalOpen() ||
        bankSystem.isModalOpen() ||
        npcDialogueSession.isActive() ||
        playgroundPlaySystem.isPlaying() ||
        streetLifeSystem.isSittingOnBench() ||
        homeGarageSystem.isSittingOnHomeSeat() ||
        homeGarageSystem.isShowerActive()
      ) {
        return;
      }
      if (konbiniShopSystem.openShelfModal(zoneId)) {
        inputManager.clearAllInputs();
        soundManager.playKonbiniRegisterSe('tap');
        emitStatus();
      }
    },
    triggerKonbiniShopInteract: () => {
      if (
        appScreenMode !== 'playing' ||
        controlMode !== 'foot' ||
        arrestCinematic?.isActive() ||
        homeGarageSystem.isModalOpen() ||
        homeGarageSystem.isRestFadeActive() ||
        missionLoopSystem.isModalOpen() ||
        bankSystem.isModalOpen() ||
        npcDialogueSession.isActive() ||
        playgroundPlaySystem.isPlaying() ||
        streetLifeSystem.isSittingOnBench() ||
        homeGarageSystem.isSittingOnHomeSeat() ||
        homeGarageSystem.isShowerActive() ||
        !konbiniShopSystem.canOpen()
      ) {
        return;
      }
      if (konbiniShopSystem.openRegisterModal()) {
        inputManager.clearAllInputs();
        soundManager.playKonbiniRegisterSe('tap');
        emitStatus();
      }
    },
    closeKonbiniShopModal: () => {
      if (konbiniShopSystem.closeModal()) {
        inputManager.clearAllInputs();
        soundManager.playKonbiniRegisterSe('tap');
        emitStatus();
      }
    },
    addKonbiniBasketItem: (itemId: string) => {
      if (!konbiniShopSystem.isModalOpen()) return;
      const res = konbiniShopSystem.addToBasket(itemId);
      if (res.ok) {
        soundManager.playKonbiniAlertSe('basket_add');
      } else {
        soundManager.playKonbiniRegisterSe('error');
      }
      emitStatus();
    },
    removeKonbiniBasketItem: (itemId: string) => {
      if (!konbiniShopSystem.isModalOpen()) return;
      const res = konbiniShopSystem.removeFromBasket(itemId);
      if (res.ok) {
        soundManager.playKonbiniAlertSe('basket_remove');
      } else {
        soundManager.playKonbiniRegisterSe('error');
      }
      emitStatus();
    },
    checkoutKonbiniBasket: (options?: KonbiniCheckoutOptions) => {
      if (konbiniShopSystem.getModalMode() !== 'register') return;
      const res = konbiniShopSystem.checkoutBasket(
        walletSystem,
        performance.now(),
        options ?? { mode: 'standard' },
      );
      if (res.ok) {
        soundManager.playKonbiniRegisterSe('purchase');
        homeGarageSystem.saveProgressionImmediate(
          timeOfDayController?.getMode() ?? 'day',
          weatherController?.getMode() ?? 'sunny',
          coinSystem.getStatus().totalCollected,
        );
        refreshTitleSaveSummary();
      } else if (res.reason !== 'cooldown') {
        soundManager.playKonbiniRegisterSe('error');
      }
      emitStatus();
    },
    playPaymentPracticeSe: (kind: 'tap' | 'correct' | 'hint') => {
      soundManager.playKonbiniRegisterSe(kind);
    },
    buyKonbiniItem: (itemId: string) => {
      if (!konbiniShopSystem.isModalOpen()) return;
      const res = konbiniShopSystem.purchaseItem(
        itemId,
        walletSystem,
        performance.now(),
      );
      if (res.ok) {
        soundManager.playKonbiniRegisterSe('purchase');
        homeGarageSystem.saveProgressionImmediate(
          timeOfDayController?.getMode() ?? 'day',
          weatherController?.getMode() ?? 'sunny',
          coinSystem.getStatus().totalCollected,
        );
        refreshTitleSaveSummary();
      } else if (res.reason !== 'cooldown') {
        soundManager.playKonbiniRegisterSe('error');
      }
      emitStatus();
    },
    useKonbiniItem: (itemId: string) => {
      if (!konbiniShopSystem.isModalOpen()) return;
      const res = konbiniShopSystem.useItem(itemId, performance.now());
      if (res.ok && res.category) {
        soundManager.playKonbiniConsumeSe(res.category, res.boostApplied);
        homeGarageSystem.saveProgressionImmediate(
          timeOfDayController?.getMode() ?? 'day',
          weatherController?.getMode() ?? 'sunny',
          coinSystem.getStatus().totalCollected,
        );
        refreshTitleSaveSummary();
      } else {
        soundManager.playKonbiniRegisterSe('error');
      }
      emitStatus();
    },
    triggerTrainInteract: () => {
      if (executeTrainInteractAction()) {
        emitStatus();
      }
    },
    closeTrainTicketModal: () => {
      if (trainTransitSystem.closeTicketModal()) {
        inputManager.clearAllInputs();
        soundManager.playAtmBeep('tap');
        emitStatus();
      }
    },
    purchaseTrainTicketDirect: () => {
      if (!trainTransitSystem.isTicketModalOpen()) return;
      const res = trainTransitSystem.purchaseTicket(walletSystem);
      if (res.ok) {
        soundManager.playTrainTicketIssue();
        homeGarageSystem.saveProgressionImmediate(
          timeOfDayController?.getMode() ?? 'day',
          weatherController?.getMode() ?? 'sunny',
          coinSystem.getStatus().totalCollected,
        );
        refreshTitleSaveSummary();
      } else {
        soundManager.playAtmBeep('error');
      }
      emitStatus();
    },
    purchaseTrainTicketWithPractice: (
      payload: PaymentPracticeCompletionPayload,
    ) => {
      if (!trainTransitSystem.isTicketModalOpen()) return;
      const res = trainTransitSystem.purchaseTicket(walletSystem, payload);
      if (res.ok) {
        soundManager.playTrainTicketIssue();
        homeGarageSystem.saveProgressionImmediate(
          timeOfDayController?.getMode() ?? 'day',
          weatherController?.getMode() ?? 'sunny',
          coinSystem.getStatus().totalCollected,
        );
        refreshTitleSaveSummary();
      } else {
        soundManager.playAtmBeep('error');
      }
      emitStatus();
    },
    issueFreeReturnTrainTicket: () => {
      if (!trainTransitSystem.isTicketModalOpen()) return;
      if (trainTransitSystem.issueEmergencyReturnPass(walletSystem)) {
        soundManager.playTrainTicketIssue();
        emitStatus();
      }
    },
    skipTrainCabinRide: () => {
      if (trainTransitSystem.requestSkipCabin()) {
        soundManager.playAtmBeep('tap');
        emitStatus();
      }
    },
    triggerCruiseInteract: () => {
      if (executeCruiseInteractAction()) {
        emitStatus();
      }
    },
    closeCruiseTicketModal: () => {
      if (baysideCruiseSystem.closeTicketModal()) {
        inputManager.clearAllInputs();
        soundManager.playAtmBeep('tap');
        emitStatus();
      }
    },
    selectCruiseCourse: (courseId: BaysideCruiseCourseId) => {
      if (baysideCruiseSystem.selectCourse(courseId)) {
        soundManager.playAtmBeep('tap');
        emitStatus();
      }
    },
    purchaseCruiseTicketDirect: (courseId?: BaysideCruiseCourseId) => {
      if (!baysideCruiseSystem.isTicketModalOpen()) return;
      const heroVip = kuroshioMysterySave.compassUnlocked;
      const res =
        baysideCruiseSystem.getTicketModalContext() === 'island_return'
          ? baysideCruiseSystem.purchaseIslandReturnTicketDirect(
              walletSystem,
              heroVip,
            )
          : baysideCruiseSystem.purchaseTicketDirect(
              walletSystem,
              courseId,
              heroVip,
            );
      if (res.ok) {
        soundManager.playTrainTicketIssue();
        homeGarageSystem.saveProgressionImmediate(
          timeOfDayController?.getMode() ?? 'day',
          weatherController?.getMode() ?? 'sunny',
          coinSystem.getStatus().totalCollected,
        );
        refreshTitleSaveSummary();
      } else {
        soundManager.playAtmBeep('error');
      }
      emitStatus();
    },
    purchaseCruiseTicketWithPractice: (
      payload: PaymentPracticeCompletionPayload,
      courseId?: BaysideCruiseCourseId,
    ) => {
      if (!baysideCruiseSystem.isTicketModalOpen()) return;
      const heroVip = kuroshioMysterySave.compassUnlocked;
      const res =
        baysideCruiseSystem.getTicketModalContext() === 'island_return'
          ? baysideCruiseSystem.purchaseIslandReturnTicketWithPractice(
              walletSystem,
              payload,
              heroVip,
            )
          : baysideCruiseSystem.purchaseTicketWithPractice(
              walletSystem,
              payload,
              courseId,
              heroVip,
            );
      if (res.ok) {
        soundManager.playTrainTicketIssue();
        homeGarageSystem.saveProgressionImmediate(
          timeOfDayController?.getMode() ?? 'day',
          weatherController?.getMode() ?? 'sunny',
          coinSystem.getStatus().totalCollected,
        );
        refreshTitleSaveSummary();
      } else {
        soundManager.playAtmBeep('error');
      }
      emitStatus();
    },
    captureCruisePhoto: () => {
      if (!baysideCruiseSystem.isCruiseActive()) return;
      const res = baysideCruiseSystem.captureCruisePhoto();
      if (res.captured) {
        soundManager.playCameraShutter();
        emitStatus();
      }
    },
    dismissCruiseResultBanner: () => {
      if (baysideCruiseSystem.dismissResultBanner()) {
        soundManager.playAtmBeep('tap');
        emitStatus();
      }
    },
    toggleCruiseCameraMode: () => {
      if (!baysideCruiseSystem.isCruiseActive()) return;
      baysideCruiseSystem.toggleCameraMode();
      soundManager.playAtmBeep('tap');
      emitStatus();
    },
    returnCruiseToPort: () => {
      if (!baysideCruiseSystem.isCruiseActive()) return;
      const dir = baysideCruiseSystem.getActiveVoyageDirection();
      if (dir !== 'none') {
        finishIslandVoyage(dir === 'to_island' ? 'island' : 'takeshiba', true);
      } else {
        finishBaysideCruiseAndDisembark(true, false);
      }
    },
    issueFreeIslandReturnTicket: () => {
      if (baysideCruiseSystem.issueFreeIslandReturnTicket(walletSystem)) {
        soundManager.playTrainTicketIssue();
        homeGarageSystem.saveProgressionImmediate(
          timeOfDayController?.getMode() ?? 'day',
          weatherController?.getMode() ?? 'sunny',
          coinSystem.getStatus().totalCollected,
        );
        refreshTitleSaveSummary();
        emitStatus();
      }
    },
    skipSeaVoyage: () => {
      const dir = baysideCruiseSystem.skipSeaVoyage();
      if (dir !== 'none') {
        finishIslandVoyage(dir === 'to_island' ? 'island' : 'takeshiba', true);
      }
    },
    toggleIslandTreasureSensor: () => {
      islandTreasureSensorEnabled = !islandTreasureSensorEnabled;
      if (!islandTreasureSensorEnabled) {
        islandArea?.setTreasureSparkleTarget(null);
      }
      soundManager.playAtmBeep('tap');
      emitStatus();
    },
    openIslandTreasureBook: () => {
      if (
        activeWorldArea !== 'island' ||
        baysideCruiseSystem.isCruiseActive() ||
        islandBinocularsActive ||
        islandWatercraftSim.active ||
        islandWatercraftMenuOpen ||
        kuroshioNotebookOpen ||
        kuroshioPuzzleOpen ||
        kuroshioUnlockCinematicActive ||
        kuroshioNewspaperOpen ||
        kuroshioTvNewsOpen ||
        kuroshioEventModal !== null
      ) {
        return;
      }
      closeNpcDialogueInternal(false);
      islandTreasureBookOpen = true;
      inputManager.clearAllInputs();
      soundManager.playDialogueUiSe('open');
      emitStatus();
    },
    closeIslandTreasureBook: () => {
      if (!islandTreasureBookOpen) return;
      islandTreasureBookOpen = false;
      inputManager.clearAllInputs();
      soundManager.playDialogueUiSe('close');
      emitStatus();
    },
    dismissIslandTreasureCard: () => {
      if (!islandDiscoveryCard) return;
      islandDiscoveryCard = null;
      inputManager.clearAllInputs();
      soundManager.playDialogueUiSe('close');
      emitStatus();
    },
    inspectNearbyIslandTreasure: () => {
      if (inspectNearbyIslandTreasureInternal()) {
        emitStatus();
      }
    },
    openKuroshioNotebook: () => {
      if (
        (activeWorldArea !== 'island' &&
          kuroshioMysterySave.stage !== 'completed') ||
        baysideCruiseSystem.isCruiseActive() ||
        islandBinocularsActive ||
        islandWatercraftSim.active ||
        islandWatercraftMenuOpen ||
        islandFishingSim.active ||
        islandFishingModalTab !== 'none' ||
        islandTreasureBookOpen ||
        islandDiscoveryCard !== null ||
        kuroshioPuzzleOpen ||
        kuroshioUnlockCinematicActive ||
        kuroshioNewspaperOpen ||
        kuroshioTvNewsOpen ||
        kuroshioEventModal !== null
      ) {
        return;
      }
      closeNpcDialogueInternal(false);
      kuroshioNotebookOpen = true;
      inputManager.clearAllInputs();
      soundManager.playDialogueUiSe('open');
      emitStatus();
    },
    closeKuroshioNotebook: () => {
      if (!kuroshioNotebookOpen) return;
      kuroshioNotebookOpen = false;
      inputManager.clearAllInputs();
      soundManager.playDialogueUiSe('close');
      emitStatus();
    },
    dismissKuroshioEventModal: (openNotebookAfter = false) => {
      if (!kuroshioEventModal) return;
      const shouldOpenNewspaper =
        kuroshioEventModal.nextAction === 'open_newspaper' &&
        kuroshioPendingTickerAfterNewspaper;
      kuroshioEventModal = null;
      if (shouldOpenNewspaper) {
        kuroshioNewspaperOpen = true;
        kuroshioNewspaperAnimateSpin = true;
        soundManager.playCameraShutter();
      } else if (
        openNotebookAfter &&
        (activeWorldArea === 'island' ||
          kuroshioMysterySave.stage === 'completed')
      ) {
        kuroshioNotebookOpen = true;
        soundManager.playDialogueUiSe('open');
      } else {
        soundManager.playDialogueUiSe('close');
      }
      inputManager.clearAllInputs();
      emitStatus();
    },
    interactNearbyKuroshioObject: () => {
      if (interactNearbyKuroshioObjectInternal()) {
        emitStatus();
      }
    },
    closeKuroshioVaultPuzzle: () => {
      if (!kuroshioPuzzleOpen) return;
      kuroshioPuzzleOpen = false;
      inputManager.clearAllInputs();
      soundManager.playDialogueUiSe('close');
      emitStatus();
    },
    playKuroshioPuzzleSe: (kind: 'tap' | 'wrong' | 'solve') => {
      soundManager.playKuroshioPuzzleSe(kind);
    },
    completeKuroshioVaultPuzzle: () => {
      if (
        !kuroshioPuzzleOpen &&
        kuroshioMysterySave.stage !== 'final_vault'
      ) {
        return;
      }
      kuroshioPuzzleOpen = false;
      const outcome = completeKuroshioFinale(
        kuroshioMysterySave,
        new Date().toISOString(),
      );
      kuroshioMysterySave = outcome.nextState;
      if (outcome.rewardYen > 0) {
        walletSystem.addBonus(outcome.rewardYen);
      }
      persistKuroshioSaveImmediate();
      refreshTitleSaveSummary();
      syncKuroshioVisualsState();
      buddyManager?.notifyMysteryProgress(kuroshioMysterySave.stage, true);

      const px =
        KUROSHIO_VAULT_SPEC.x + Math.sin(KUROSHIO_VAULT_SPEC.yaw) * 4.4;
      const pz =
        KUROSHIO_VAULT_SPEC.z + Math.cos(KUROSHIO_VAULT_SPEC.yaw) * 4.4;
      const py = sampleIslandGroundY(px, pz);
      if (playerController) {
        playerController.teleportTo(
          px,
          py,
          pz,
          KUROSHIO_VAULT_SPEC.yaw + Math.PI,
        );
        playerController.getPosition(playerPos);
        focusPos.copy(playerPos);
      }

      kuroshioUnlockCinematicActive = true;
      kuroshioUnlockCinematicElapsedSec = 0;
      kuroshioCinematicCueLocks = false;
      kuroshioCinematicCueDoors = false;
      kuroshioCinematicCueFanfare = false;
      islandArea?.startKuroshioUnlockCinematic();
      inputManager.clearAllInputs();
      emitStatus();
    },
    openKuroshioNewspaper: (fromDiscovery = false) => {
      kuroshioEventModal = null;
      kuroshioNotebookOpen = false;
      kuroshioTvNewsOpen = false;
      kuroshioNewspaperOpen = true;
      kuroshioNewspaperAnimateSpin = fromDiscovery;
      inputManager.clearAllInputs();
      if (fromDiscovery) {
        soundManager.playCameraShutter();
      } else {
        soundManager.playDialogueUiSe('open');
      }
      emitStatus();
    },
    closeKuroshioNewspaper: () => {
      if (!kuroshioNewspaperOpen) return;
      kuroshioNewspaperOpen = false;
      inputManager.clearAllInputs();
      if (kuroshioPendingTickerAfterNewspaper) {
        kuroshioPendingTickerAfterNewspaper = false;
        kuroshioNewsTickerText = KUROSHIO_NEWS_TICKER_TEXT;
        kuroshioNewsTickerTimerSec = 12.0;
        soundManager.playNewsFlashChime();
      } else {
        soundManager.playDialogueUiSe('close');
      }
      emitStatus();
    },
    openKuroshioCaptainWill: () => {
      kuroshioNotebookOpen = false;
      openKuroshioCaptainWillInternal(false);
      inputManager.clearAllInputs();
      soundManager.playDialogueUiSe('open');
      emitStatus();
    },
    closeKuroshioTvNews: () => {
      if (!kuroshioTvNewsOpen) return;
      kuroshioTvNewsOpen = false;
      tvLiveCtxScratch.timeOfDay = timeOfDayController?.getMode() ?? 'day';
      tvLiveCtxScratch.weather = weatherController?.getMode() ?? 'sunny';
      tvLiveCtxScratch.walletBalance = walletSystem.getBalance();
      tvLiveCtxScratch.kuroshioCompleted =
        kuroshioMysterySave.stage === 'completed';
      playerHome.setTvChannel(0, tvLiveCtxScratch);
      inputManager.clearAllInputs();
      soundManager.playTvSwitch(false);
      emitStatus();
    },
    stepKuroshioTvNewsScene: (delta: -1 | 1) => {
      if (!kuroshioTvNewsOpen) return;
      const program = buildKuroshioTvProgram(kuroshioMysterySave.stage);
      const nextIdx = stepKuroshioTvSceneIndex(
        kuroshioTvNewsSceneIndex,
        delta,
        program.scenes.length,
      );
      if (nextIdx === kuroshioTvNewsSceneIndex) return;
      kuroshioTvNewsSceneIndex = nextIdx;
      soundManager.playTvNewsJingle('cut');
      emitStatus();
    },
    setKuroshioTvNewsScene: (index: number) => {
      if (!kuroshioTvNewsOpen) return;
      const program = buildKuroshioTvProgram(kuroshioMysterySave.stage);
      const nextIdx = clampKuroshioTvSceneIndex(index, program.scenes.length);
      if (nextIdx === kuroshioTvNewsSceneIndex) return;
      kuroshioTvNewsSceneIndex = nextIdx;
      soundManager.playTvNewsJingle('cut');
      emitStatus();
    },
    cycleHomeTvChannelFromModal: () => {
      kuroshioTvNewsOpen = false;
      tvLiveCtxScratch.timeOfDay = timeOfDayController?.getMode() ?? 'day';
      tvLiveCtxScratch.weather = weatherController?.getMode() ?? 'sunny';
      tvLiveCtxScratch.walletBalance = walletSystem.getBalance();
      tvLiveCtxScratch.kuroshioCompleted =
        kuroshioMysterySave.stage === 'completed';
      if (vrSessionManager) {
        tvLiveCtxScratch.zfNewsHeadline = buildZeroFrontierTvBroadcast(
          vrSessionManager.getStatusSnapshot(),
        ).headline;
      }
      const res = playerHome.triggerGimmick('tv', tvLiveCtxScratch);
      if (res) {
        soundManager.playTvSwitch(res.soundEvent !== 'tv_off');
        homeGarageSystem.showToast(res.toastMessage, res.toastSubText, 'save', 2200);
      }
      inputManager.clearAllInputs();
      emitStatus();
    },
    toggleKuroshioWatercraftGoldSkin: () => {
      const res = toggleKuroshioWatercraftGoldSkin(kuroshioMysterySave);
      if (!res.changed) return;
      kuroshioMysterySave = res.nextState;
      persistKuroshioSaveImmediate();
      syncKuroshioVisualsState();
      soundManager.playAtmBeep('tap');
      showKuroshioToast(
        res.nextState.watercraftGoldSkin
          ? '👑 水上バイク：クロシオ・ゴールド仕様 ON！'
          : '🚤 水上バイク：通常カラーに もどしたよ',
        3.5,
      );
      emitStatus();
    },
    compassFastTravelToArea: (area: WorldAreaId) => {
      if (
        !kuroshioMysterySave.compassUnlocked ||
        arrestCinematic?.isActive() ||
        kuroshioUnlockCinematicActive
      ) {
        return;
      }
      const targetId: DebugWarpTargetId =
        area === 'city'
          ? 'city'
          : area === 'takeshiba'
            ? 'takeshiba'
            : 'island_pier';
      performDebugWarpInternal(targetId, false);
      if (area === 'island') {
        baysideCruiseSystem.markIslandVisited();
      }
      soundManager.playKuroshioDiscoverySe('clue');
      showKuroshioToast('🧭 蒼海の羅針盤 で すぐ いどう したよ！', 2.8);
      emitStatus();
    },
    enterIslandBinoculars: () => {
      if (enterIslandBinocularsInternal()) {
        emitStatus();
      }
    },
    exitIslandBinoculars: () => {
      if (exitIslandBinocularsInternal(true)) {
        emitStatus();
      }
    },
    setIslandBinocularsZoom: (zoom: BinocularZoomLevel) => {
      if (!islandBinocularsActive) return;
      if (islandBinocularsZoom === zoom) return;
      islandBinocularsZoom = zoom;
      camera.fov = getBinocularFovDeg(zoom);
      camera.updateProjectionMatrix();
      soundManager.playBinocularsZoom(zoom);
      emitStatus();
    },
    panIslandBinoculars: (deltaYawRad: number, deltaPitchRad: number) => {
      if (!islandBinocularsActive) return;
      const scale = getBinocularPanScale(islandBinocularsZoom);
      islandBinocularsYaw = wrapBinocularYaw(
        islandBinocularsYaw + deltaYawRad * scale,
      );
      islandBinocularsPitch = clampBinocularPitch(
        islandBinocularsPitch + deltaPitchRad * scale,
      );
      emitStatus();
    },
    openIslandWatercraftMenu: () => {
      if (openIslandWatercraftMenuInternal()) {
        emitStatus();
      }
    },
    closeIslandWatercraftMenu: () => {
      if (!islandWatercraftMenuOpen) return;
      islandWatercraftMenuOpen = false;
      inputManager.clearAllInputs();
      soundManager.playDialogueUiSe('close');
      emitStatus();
    },
    startIslandWatercraftMode: (mode: WatercraftModeId) => {
      if (startIslandWatercraftModeInternal(mode)) {
        emitStatus();
      }
    },
    returnIslandWatercraftToPier: () => {
      if (returnIslandWatercraftToPierInternal(true, true)) {
        emitStatus();
      }
    },
    openIslandFishingModal: (tab: Exclude<FishingModalTab, 'none'>) => {
      if (openIslandFishingModalInternal(tab)) {
        emitStatus();
      }
    },
    closeIslandFishingModal: () => {
      if (islandFishingModalTab !== 'none') {
        islandFishingModalTab = 'none';
        inputManager.clearAllInputs();
        emitStatus();
      }
    },
    startIslandFishingAtNearbySpot: () => {
      const spotId: FishingSpotId = islandFishingNearbySpotId ?? 'pier';
      if (startIslandFishingAtSpotInternal(spotId)) {
        emitStatus();
      }
    },
    exitIslandFishing: () => {
      if (kuroshioPendingAct3ModalAfterReveal) {
        exitIslandFishingInternal(false);
        openKuroshioAct3DecodedModalInternal();
      } else {
        exitIslandFishingInternal(true);
      }
      emitStatus();
    },
    setIslandFishingAimInput: (dir: -1 | 0 | 1) => {
      islandFishingTouchAimDir = dir;
    },
    setIslandFishingActionHeld: (held: boolean) => {
      islandFishingTouchActionHeld = held;
    },
    triggerIslandFishingActionTap: () => {
      islandFishingActionTapQueued = true;
    },
    fishingRentRod: () => {
      const res = rentFishingRod(walletSystem.getBalance());
      if (res.costYen > 0) {
        walletSystem.spend(res.costYen);
      }
      islandFishingSessionRentalRodId = res.rodId;
      saveIslandFishingImmediate();
      baysideCruiseSystem.showToast(
        res.isFreeRescue ? '🎍 おためし たけざお！' : '🎣 レンタル 完了！',
        res.message,
        res.isFreeRescue ? 'info' : 'success',
        2800,
      );
      emitStatus();
    },
    fishingBuyRod: (rodId: FishingRodId) => {
      const res = buyFishingRod(
        islandFishingSave,
        rodId,
        walletSystem.getBalance(),
      );
      if (res.ok) {
        walletSystem.spend(res.costYen);
        islandFishingSave = res.nextSave;
        saveIslandFishingImmediate();
        soundManager.playFishingCatchFanfare(3);
      }
      baysideCruiseSystem.showToast(
        res.ok ? '✨ マイざお ゲット！' : '⚠ かえなかったよ',
        res.message,
        res.ok ? 'success' : 'warn',
        2800,
      );
      emitStatus();
    },
    fishingEquipRod: (rodId: FishingRodId) => {
      if (
        rodId === 'rental_family' ||
        rodId === 'trial_bamboo'
      ) {
        if (islandFishingSessionRentalRodId === rodId) {
          islandFishingSave.equippedRodId = null;
          saveIslandFishingImmediate();
          emitStatus();
        }
        return;
      }
      if (islandFishingSave.ownedRodIds.includes(rodId)) {
        islandFishingSave = cloneFishingSave(islandFishingSave);
        islandFishingSave.equippedRodId = rodId;
        saveIslandFishingImmediate();
        emitStatus();
      }
    },
    fishingBuyBait: (baitId: FishingBaitId) => {
      const res = buyFishingBait(
        islandFishingSave,
        baitId,
        walletSystem.getBalance(),
      );
      if (res.ok) {
        walletSystem.spend(res.costYen);
        islandFishingSave = res.nextSave;
        saveIslandFishingImmediate();
      }
      baysideCruiseSystem.showToast(
        res.ok ? '🪱 エサ・ルアー かったよ！' : '⚠ かえなかったよ',
        res.message,
        res.ok ? 'success' : 'warn',
        2400,
      );
      emitStatus();
    },
    fishingEquipBait: (baitId: FishingBaitId) => {
      if (islandFishingSave.baits[baitId] > 0) {
        islandFishingSave = cloneFishingSave(islandFishingSave);
        islandFishingSave.equippedBaitId = baitId;
        saveIslandFishingImmediate();
        emitStatus();
      }
    },
    fishingClaimFreeBait: () => {
      const res = claimFreeTrialIsomi(
        islandFishingSave,
        walletSystem.getBalance(),
      );
      if (res.ok) {
        islandFishingSave = res.nextSave;
        saveIslandFishingImmediate();
      }
      baysideCruiseSystem.showToast(
        res.ok ? '🪱 おためし イソメ！' : '⚠ もらえなかったよ',
        res.message,
        res.ok ? 'success' : 'warn',
        2600,
      );
      emitStatus();
    },
    fishingKeepCatch: () => {
      const pending = islandFishingSim.pendingCatch;
      if (pending?.isKuroshioSealedBottle || kuroshioPendingAct3ModalAfterReveal) {
        exitIslandFishingInternal(false);
        openKuroshioAct3DecodedModalInternal();
        emitStatus();
        return;
      }
      if (!pending) return;
      const stored = recordAndStoreCatch(islandFishingSave, pending, true);
      islandFishingSave = stored.nextSave;
      saveIslandFishingImmediate();
      baysideCruiseSystem.showToast(
        stored.revealInfo.savedInCooler
          ? `🧊 ${pending.name} を クーラーに いれたよ！`
          : '⚠ クーラーが いっぱい！（ずかん のみ きろく）',
        stored.revealInfo.savedInCooler
          ? 'つりぐや で うる / すいぞくかん / BBQ が できるよ'
          : 'つりぐや や BBQ で へらしてね',
        stored.revealInfo.savedInCooler ? 'success' : 'warn',
        1900,
      );
      islandArea?.hideFishingCatchReveal();
      islandFishingRevealHandled = false;
      const nextRod = resolveActiveFishingRodId(
        islandFishingSave,
        islandFishingSessionRentalRodId,
      );
      if (!nextRod || islandFishingSave.baits[islandFishingSave.equippedBaitId] <= 0) {
        exitIslandFishingInternal(false);
        islandFishingModalTab = 'shop';
      } else {
        beginFishingAtSpot(
          islandFishingSim,
          islandFishingSim.spotId,
          nextRod,
          islandFishingSave.equippedBaitId,
        );
      }
      emitStatus();
    },
    fishingReleaseCatch: () => {
      const pending = islandFishingSim.pendingCatch;
      if (pending?.isKuroshioSealedBottle || kuroshioPendingAct3ModalAfterReveal) {
        exitIslandFishingInternal(false);
        openKuroshioAct3DecodedModalInternal();
        emitStatus();
        return;
      }
      if (pending) {
        const stored = recordAndStoreCatch(islandFishingSave, pending, false);
        islandFishingSave = stored.nextSave;
        saveIslandFishingImmediate();
        baysideCruiseSystem.showToast(
          `🌊 ${pending.name} を うみに かえしたよ`,
          'ずかん に きろく したよ！',
          'info',
          1600,
        );
      }
      islandArea?.hideFishingCatchReveal();
      islandFishingRevealHandled = false;
      const nextRod = resolveActiveFishingRodId(
        islandFishingSave,
        islandFishingSessionRentalRodId,
      );
      if (!nextRod || islandFishingSave.baits[islandFishingSave.equippedBaitId] <= 0) {
        exitIslandFishingInternal(false);
        islandFishingModalTab = 'shop';
      } else {
        beginFishingAtSpot(
          islandFishingSim,
          islandFishingSim.spotId,
          nextRod,
          islandFishingSave.equippedBaitId,
        );
      }
      emitStatus();
    },
    fishingCastAgain: () => {
      islandArea?.hideFishingCatchReveal();
      islandFishingRevealHandled = false;
      const nextRod = resolveActiveFishingRodId(
        islandFishingSave,
        islandFishingSessionRentalRodId,
      );
      if (!nextRod) {
        exitIslandFishingInternal(false);
        islandFishingModalTab = 'shop';
        emitStatus();
        return;
      }
      if (islandFishingSave.baits[islandFishingSave.equippedBaitId] <= 0) {
        if (islandFishingSave.baits.isomi > 0) islandFishingSave.equippedBaitId = 'isomi';
        else if (islandFishingSave.baits.okiami > 0) islandFishingSave.equippedBaitId = 'okiami';
        else if (islandFishingSave.baits.metal_jig > 0) islandFishingSave.equippedBaitId = 'metal_jig';
        else {
          exitIslandFishingInternal(false);
          islandFishingModalTab = 'shop';
          emitStatus();
          return;
        }
      }
      resetFishingToAim(islandFishingSim);
      islandFishingSim.rodId = nextRod;
      islandFishingSim.baitId = islandFishingSave.equippedBaitId;
      emitStatus();
    },
    fishingSellCoolerItem: (uid: string) => {
      const res = sellCoolerItem(islandFishingSave, uid);
      if (res.ok) {
        islandFishingSave = res.nextSave;
        walletSystem.addBonus(res.earnedYen);
        saveIslandFishingImmediate();
      }
      baysideCruiseSystem.showToast(
        res.ok ? `💰 +¥${res.earnedYen.toLocaleString('en-US')}` : '⚠ うれなかったよ',
        res.message,
        res.ok ? 'success' : 'warn',
        2400,
      );
      emitStatus();
    },
    fishingSellAllCooler: () => {
      const res = sellAllCoolerItems(islandFishingSave);
      if (res.ok) {
        islandFishingSave = res.nextSave;
        walletSystem.addBonus(res.earnedYen);
        saveIslandFishingImmediate();
        soundManager.playFishingCatchFanfare(2);
      }
      baysideCruiseSystem.showToast(
        res.ok ? `💰 まとめうり +¥${res.earnedYen.toLocaleString('en-US')}` : 'クーラー からっぽ',
        res.message,
        res.ok ? 'success' : 'warn',
        2800,
      );
      emitStatus();
    },
    fishingDonateToAquarium: (uid: string) => {
      const res = donateFishToAquarium(islandFishingSave, uid);
      if (res.ok) {
        islandFishingSave = res.nextSave;
        walletSystem.addBonus(res.totalEarnedYen);
        saveIslandFishingImmediate();
        soundManager.playFishingCatchFanfare(res.isFirstTimeSpecies ? 4 : 2);
      }
      baysideCruiseSystem.showToast(
        res.ok
          ? res.isFirstTimeSpecies
            ? `🐠 すいぞくかん とうろく！ (${res.donatedSpeciesCount}/14)`
            : '🐠 すいぞくかん へ おくったよ！'
          : '⚠ おくれないよ',
        res.message,
        res.ok ? 'success' : 'warn',
        3200,
      );
      emitStatus();
    },
    fishingCookCoolerFish: (uid: string) => {
      const res = cookCoolerFish(islandFishingSave, uid);
      if (res.ok && res.buff) {
        islandFishingSave = res.nextSave;
        islandFishingFoodBuff = { ...res.buff };
        islandArea?.triggerBbqCookSteam();
        soundManager.playBbqSizzle();
        saveIslandFishingImmediate();
      }
      baysideCruiseSystem.showToast(
        res.ok ? `🔥 ${res.dishName}` : '⚠ やけないよ',
        res.message,
        res.ok ? 'success' : 'warn',
        3400,
      );
      emitStatus();
    },
    debugWarpToTarget: (targetId: DebugWarpTargetId) => {
      if (appScreenMode !== 'playing') return;
      performDebugWarpInternal(targetId, true);
    },
    triggerNpcTalk: () => {
      if (startNpcDialogueWithNearby()) {
        emitStatus();
      }
    },
    advanceNpcDialogue: () => {
      if (!npcDialogueSession.isActive()) return;
      const outcome = npcDialogueSession.advance(Date.now());
      persistNpcRelationsIfDirty();
      if (outcome === 'next_page') {
        soundManager.playDialogueUiSe('advance');
        emitStatus();
      } else if (outcome === 'ended') {
        pedestrianManager.endCitizenDialogue(null);
        takeshibaArea?.endNpcDialogue(null);
        islandArea?.endNpcDialogue(null);
        inputManager.clearAllInputs();
        soundManager.playDialogueUiSe('close');
        flushPendingKuroshioPrologueFromDialogue();
        emitStatus();
      }
    },
    selectNpcDialogueChoice: (choiceIndex: number) => {
      if (!npcDialogueSession.isActive()) return;
      const prevSnap = npcDialogueSession.buildStatusSnapshot(
        false,
        null,
        '',
        Infinity,
      );
      const chosenId = prevSnap.choices[choiceIndex]?.id ?? '';
      if (npcDialogueSession.selectChoice(choiceIndex, Date.now())) {
        if (chosenId) {
          handleKuroshioDialogueChoiceId(chosenId);
        }
        persistNpcRelationsIfDirty();
        if (!npcDialogueSession.isActive()) {
          pedestrianManager.endCitizenDialogue(null);
          takeshibaArea?.endNpcDialogue(null);
          islandArea?.endNpcDialogue(null);
          inputManager.clearAllInputs();
          soundManager.playDialogueUiSe('close');
          flushPendingKuroshioPrologueFromDialogue();
        } else {
          soundManager.playDialogueUiSe('choice');
        }
        emitStatus();
      }
    },
    closeNpcDialogue: () => {
      if (closeNpcDialogueInternal(true)) {
        flushPendingKuroshioPrologueFromDialogue();
        emitStatus();
      }
    },
    setTouchMove: (x: number, y: number) => {
      inputManager.setTouchMove(x, y);
    },
    addLookDelta: (dx: number, dy: number) => {
      inputManager.addLookDelta(dx, dy);
    },
    setTouchSprint: (active: boolean) => {
      inputManager.setTouchSprint(active);
    },
    triggerJump: () => {
      inputManager.triggerJump();
    },
    triggerInteract: () => {
      inputManager.triggerInteract();
    },
    triggerBicycleBell: () => {
      inputManager.triggerBicycleBell();
    },
    triggerStreetInteract: () => {
      inputManager.triggerStreetInteract();
    },
    triggerPlaygroundInteract: () => {
      inputManager.triggerPlaygroundInteract();
    },
    setTouchPlaygroundAction: (active: boolean) => {
      inputManager.setTouchPlaygroundAction(active);
    },
    triggerHomeGarageInteract: () => {
      if (executeHomePromptAction()) {
        emitStatus();
      }
    },
    closeHomeGarageModal: () => {
      homeGarageSystem.closeModal();
      playerHome.setClosetModalOpen(false);
      applySelectedPaintToAllPersonalVehicles();
      applyPlayerOutfitVisual(homeGarageSystem.getSelectedOutfitId());
      emitStatus();
    },
    selectPlayerOutfit: (outfitId: PlayerOutfitId) => {
      const applied = homeGarageSystem.selectPlayerOutfit(
        outfitId,
        timeOfDayController?.getMode() ?? 'day',
        weatherController?.getMode() ?? 'sunny',
        coinSystem.getStatus().totalCollected,
      );
      applyPlayerOutfitVisual(applied);
      playerHome.setClosetModalOpen(false);
      soundManager.playOutfitChange();
      refreshTitleSaveSummary();
      emitStatus();
    },
    previewPlayerOutfit: (outfitId: PlayerOutfitId | null) => {
      applyPlayerOutfitVisual(
        outfitId ?? homeGarageSystem.getSelectedOutfitId(),
      );
    },
    restAtHomeBed: (mode: TimeOfDayMode, label: string) => {
      if (
        homeGarageSystem.restToTimeOfDay(
          mode,
          label,
          policeSystem?.getWantedLevel() ?? 0,
        )
      ) {
        inputManager.clearAllInputs();
        emitStatus();
      }
    },
    saveGameAtHome: () => {
      homeGarageSystem.saveNow(
        timeOfDayController?.getMode() ?? 'day',
        weatherController?.getMode() ?? 'sunny',
        coinSystem.getStatus().totalCollected,
        () => soundManager.playSaveChime(),
      );
      refreshTitleSaveSummary();
      emitStatus();
    },
    setHomeSpawnPreference: (pref: HomeSpawnPreference) => {
      homeGarageSystem.setSpawnPreference(
        pref,
        timeOfDayController?.getMode() ?? 'day',
        weatherController?.getMode() ?? 'sunny',
        coinSystem.getStatus().totalCollected,
      );
      refreshTitleSaveSummary();
      emitStatus();
    },
    resetHomeSaveData: () => {
      cancelHomeShower();
      if (homeGarageSystem.isSittingOnHomeSeat()) {
        standUpFromHomeSeat();
      }
      homeGarageSystem.resetAllSaveData(buildHomeGarageActionContext());
      playerHome.setClosetModalOpen(false);
      // 5-LOOP1 / 5-NPC3b / 5-ATM1 / 5-KONBINI2 / HOME-12: 所持金・銀行口座・コンビニ所持品・タイムアタック記録・ミッション戦績・アンロック・カスタムペイント・重要NPC信頼度・服装も初期化
      walletSystem.resetToInitial();
      bankSystem.resetToInitial();
      konbiniShopSystem.resetToInitial();
      trainTransitSystem.resetToInitial(true);
      baysideCruiseSystem.resetTransientState(true);
      islandFishingSave = createDefaultIslandFishingSave();
      islandFishingSessionRentalRodId = null;
      islandFishingFoodBuff = null;
      exitIslandFishingInternal(false);
      resetTrainStationsAndCabin();
      if (activeWorldArea !== 'city') {
        applyActiveAreaVisibility('city');
      }
      timeAttackSystem.resetSavedRecords();
      missionLoopSystem.resetProgression(walletSystem.getBalance());
      npcDialogueSession.resetHistory();
      npcDialogueSession.resetRelations();
      applySelectedPaintToAllPersonalVehicles();
      applyPlayerOutfitVisual(homeGarageSystem.getSelectedOutfitId());
      refreshTitleSaveSummary();
      emitStatus();
    },
    storeGarageVehicleInSlot: (slotIndex: number | null) => {
      homeGarageSystem.storeCurrentVehicleInSlot(
        slotIndex,
        buildHomeGarageActionContext(),
      );
      applySelectedPaintToAllPersonalVehicles();
      emitStatus();
    },
    activateGarageSlot: (slotIndex: number) => {
      homeGarageSystem.activateGarageSlot(
        slotIndex,
        buildHomeGarageActionContext(),
      );
      applySelectedPaintToAllPersonalVehicles();
      emitStatus();
    },
    clearGarageSlot: (slotIndex: number) => {
      homeGarageSystem.clearGarageSlot(
        slotIndex,
        buildHomeGarageActionContext(),
      );
      emitStatus();
    },
    teleportToHome: () => {
      if (arrestCinematic?.isActive()) return;
      if (trainTransitSystem.isInTransit()) return;
      if (activeWorldArea !== 'city') {
        trainTransitSystem.resetToInitial(false);
        resetTrainStationsAndCabin();
        applyActiveAreaVisibility('city');
      }
      if ((policeSystem?.getWantedLevel() ?? 0) > 0) {
        homeGarageSystem.showToast(
          '🚨 警察追跡中は自宅ワープを使用できません',
          null,
          'warn',
          2800,
        );
        emitStatus();
        return;
      }
      closeNpcDialogueInternal(false);
      if (playgroundPlaySystem.isPlaying()) {
        playgroundPlaySystem.forceExit(playerController, collisionWorld);
      }
      if (streetLifeSystem.isSittingOnBench()) {
        standUpFromBench();
      }
      cancelHomeShower();
      if (homeGarageSystem.isSittingOnHomeSeat()) {
        homeGarageSystem.exitHomeSeat();
      }
      homeGarageSystem.closeModal();
      playerHome.setClosetModalOpen(false);
      applyPlayerOutfitVisual(homeGarageSystem.getSelectedOutfitId());
      bankSystem.closeModal();
      bankSystem.setCanUseAtm(false);
      konbiniShopSystem.clearTransientSessionState();
      japaneseLandmarks.resetKonbiniNorthState(konbiniNorthScratch);
      if (controlMode === 'vehicle' && activeVehicle) {
        const road = PLAYER_HOME_METRICS.homeDrivewayRoadPose;
        activeVehicle.respawnAt(road.x, road.y, road.z, road.yaw);
        tpsCamera.setIndoorConstraint(false);
        tpsCamera.alignBehind(road.yaw);
      } else if (playerController) {
        const front = PLAYER_HOME_METRICS.homeFrontSpawnPose;
        playerController.teleportTo(front.x, front.y, front.z, Math.PI);
        playerController.getPosition(playerPos);
        focusPos.copy(playerPos);
        tpsCamera.setIndoorConstraint(false);
        tpsCamera.snapToTarget(playerPos, Math.PI, front.y);
      }
      soundManager.playVehicleRecover();
      buddyManager?.notifyHomeReturn(
        {
          x: PLAYER_HOME_METRICS.homeFrontSpawnPose.x,
          y: PLAYER_HOME_METRICS.homeFrontSpawnPose.y,
          z: PLAYER_HOME_METRICS.homeFrontSpawnPose.z,
          yaw: Math.PI,
        },
        PLAYER_HOME_METRICS.homeFrontSpawnPose.y,
      );
      homeGarageSystem.showToast(
        '🏠 自宅前に移動しました',
        '西ニュータウン・マイホーム',
        'save',
        2600,
      );
      emitStatus();
    },
    openMissionModal: () => {
      if (arrestCinematic?.isActive()) return;
      closeNpcDialogueInternal(false);
      homeGarageSystem.closeModal();
      playerHome.setClosetModalOpen(false);
      applyPlayerOutfitVisual(homeGarageSystem.getSelectedOutfitId());
      missionLoopSystem.openModal();
      inputManager.clearAllInputs();
      emitStatus();
    },
    closeMissionModal: () => {
      missionLoopSystem.closeModal();
      emitStatus();
    },
    toggleMissionModal: () => {
      if (arrestCinematic?.isActive()) return;
      if (missionLoopSystem.toggleModal()) {
        closeNpcDialogueInternal(false);
        homeGarageSystem.closeModal();
        playerHome.setClosetModalOpen(false);
        applyPlayerOutfitVisual(homeGarageSystem.getSelectedOutfitId());
        inputManager.clearAllInputs();
      }
      emitStatus();
    },
    startDeliveryMission: (missionId: string) => {
      if (arrestCinematic?.isActive()) return;
      // 相互排他: 走行中タイムアタックは中断してから配達開始
      if (timeAttackSystem.isRunning()) {
        timeAttackSystem.abort();
      }
      timeAttackSystem.dismissResult();
      if (missionLoopSystem.startDeliveryMission(missionId)) {
        soundManager.playMissionStart();
        inputManager.clearAllInputs();
      }
      emitStatus();
    },
    startBusMission: (missionId: string) => {
      if (arrestCinematic?.isActive()) return;
      if (timeAttackSystem.isRunning()) {
        timeAttackSystem.abort();
      }
      timeAttackSystem.dismissResult();
      if (
        missionLoopSystem.startBusMission(
          missionId,
          controlMode === 'vehicle' ? activeVehicle : null,
          vehicleControllers,
          focusPos.x,
          focusPos.z,
        )
      ) {
        soundManager.playMissionStart();
        inputManager.clearAllInputs();
      }
      emitStatus();
    },
    startTimeAttackFromMission: () => {
      retryTimeAttackNow();
    },
    abortActiveMission: () => {
      if (missionLoopSystem.abortActiveMission(false)) {
        persistMissionProgressNow();
      }
      emitStatus();
    },
    selectOrPurchasePaint: (paintId: CustomPaintId) => {
      const res = missionLoopSystem.selectOrPurchasePaint(paintId, walletSystem);
      if (res.ok) {
        applySelectedPaintToAllPersonalVehicles();
        if (res.purchased) soundManager.playUnlockPurchase();
        persistMissionProgressNow();
      }
      emitStatus();
    },
    previewCustomPaint: (paintId: CustomPaintId | null) => {
      applyPreviewPaintToGaragedVehicle(paintId);
    },
    selectOrPurchaseHorn: (hornId: CustomHornId) => {
      const res = missionLoopSystem.selectOrPurchaseHorn(hornId, walletSystem);
      if (res.ok) {
        if (res.purchased) soundManager.playUnlockPurchase();
        soundManager.playCarHorn(false, hornId);
        persistMissionProgressNow();
      }
      emitStatus();
    },
    previewCustomHorn: (hornId: CustomHornId) => {
      soundManager.playCarHorn(false, hornId);
    },
    purchaseCarDeliveryPerk: () => {
      const already = missionLoopSystem.hasCarDeliveryPerk();
      if (missionLoopSystem.purchaseCarDeliveryPerk(walletSystem) && !already) {
        soundManager.playUnlockPurchase();
        persistMissionProgressNow();
      }
      emitStatus();
    },
    callMyGarageCar: () => {
      callMyGarageCarNow();
    },
    triggerHorn: () => {
      inputManager.triggerHorn();
    },
    setTouchVehicleSteer: (steer: number) => {
      inputManager.setTouchVehicleSteer(steer);
    },
    setTouchVehicleThrottle: (throttle: number) => {
      inputManager.setTouchVehicleThrottle(throttle);
    },
    setTouchVehicleBrake: (brake: number) => {
      inputManager.setTouchVehicleBrake(brake);
    },
    cycleVehicleSpeedMode: () => {
      if (controlMode !== 'vehicle' || !activeVehicle) {
        return null;
      }
      if (activeVehicle.isBicycle()) {
        return activeVehicle.getSpeedMode();
      }
      const next = activeVehicle.cycleSpeedMode();
      emitStatus();
      return next;
    },
    cycleTimeOfDay: () => {
      const next = timeOfDayController?.cycleMode() ?? 'day';
      syncLightingAndTone();
      emitStatus();
      return next;
    },
    cycleWeather: () => {
      const next = weatherController?.cycleMode() ?? 'sunny';
      syncLightingAndTone();
      const isClosedCar =
        controlMode === 'vehicle' &&
        activeVehicle !== null &&
        !isTwoWheeledVehicle(activeVehicle.getType());
      const isShelteredIndoor =
        appScreenMode === 'playing' &&
        (isClosedCar ||
          (controlMode === 'foot' &&
            (homeUpdateScratch.isInsideHome ||
              konbiniNorthScratch.isInsideKonbini)));
      const targetRain = next === 'rain' ? 1.0 : next === 'drizzle' ? 0.34 : 0.0;
      soundManager.updateRainAudio(targetRain, isShelteredIndoor);
      emitStatus();
      return next;
    },
    respawnCoins: () => {
      const changed = coinSystem.respawnAll();
      if (changed) {
        soundManager.playVehicleRecover();
        emitStatus();
      }
    },
    abortTimeAttack: () => {
      timeAttackSystem.abort();
      emitStatus();
    },
    retryTimeAttack: () => {
      retryTimeAttackNow();
    },
    dismissTimeAttackResult: () => {
      timeAttackSystem.dismissResult();
      emitStatus();
    },
    recoverActiveVehicle: () => {
      if (
        controlMode !== 'vehicle' ||
        !activeVehicle ||
        activeVehicle.isBurning() ||
        activeVehicle.isWrecked()
      ) {
        return false;
      }
      activeVehicle.getPosition(tempVehiclePos);
      const dims = activeVehicle.getDimensions();
      const pose = findNearestSafeRoadPose(
        tempVehiclePos.x,
        tempVehiclePos.z,
        activeVehicle.getYaw(),
        dims.width,
        dims.length,
        activeVehicle.getId(),
        collisionWorld,
      );
      activeVehicle.respawnAt(pose.x, pose.y, pose.z, pose.yaw);
      tpsCamera.alignBehind(pose.yaw);
      soundManager.playVehicleRecover();
      emitStatus();
      return true;
    },
    setPoliceArrestSequenceHandler: (handler) => {
      policeSystem?.setArrestSequenceHandler(handler);
    },
    completePoliceArrestResolution: () => {
      policeSystem?.completeArrestResolution();
      emitStatus();
    },
    continueArrestResult: () => {
      if (arrestCinematic?.continueFromResult()) {
        emitStatus();
      }
    },
    getMinimapSnapshot: (out: MinimapSnapshot) => {
      out.activeArea = activeWorldArea;
      out.cityStationRect = cityTrainStation.minimapRect;
      out.takeshibaStationRect = takeshibaArea?.getStationMinimapRect() ?? null;
      out.takeshibaBuildings = takeshibaArea?.getBuildingRects() ?? [];

      if (activeWorldArea === 'takeshiba') {
        if (baysideCruiseSystem.isCruiseActive() && takeshibaArea) {
          const shipYaw = takeshibaArea.getHeroCruiseShipPose(minimapPosScratch);
          out.playerX = minimapPosScratch.x;
          out.playerZ = minimapPosScratch.z;
          out.playerYaw = shipYaw;
        } else {
          out.playerX = playerPos.x;
          out.playerZ = playerPos.z;
          out.playerYaw = playerController ? playerController.getYaw() : 0;
        }
        out.cameraYaw = tpsCamera.getYaw();
        out.isDriving = false;
        out.drivableCount = 0;
        out.trafficCount = 0;
        out.policeCount = 0;
        out.wantedLevel = 0;
        out.coinCount = 0;
        out.timeAttackActive = false;
        out.targetGate.active = false;
        out.missionTarget.active = false;
        out.scenicSpotCount = 0;
        out.dogCount = 0;
        return;
      }

      if (activeWorldArea === 'island') {
        if (islandWatercraftSim.active) {
          out.playerX = islandWatercraftSim.x;
          out.playerZ = islandWatercraftSim.z;
          out.playerYaw = islandWatercraftSim.yaw;
          out.cameraYaw = islandWatercraftSim.yaw + islandWatercraftCamYawOffset;
          out.isDriving = true;
          const activeCourse = WATERCRAFT_COURSES[islandWatercraftSim.mode];
          const curRing =
            activeCourse.isChallenge && !islandWatercraftSim.finished
              ? activeCourse.rings[islandWatercraftSim.currentRingIndex]
              : undefined;
          if (curRing) {
            out.targetGate.active = true;
            out.targetGate.x = curRing.x;
            out.targetGate.z = curRing.z;
            out.targetGate.kind =
              islandWatercraftSim.currentRingIndex === activeCourse.rings.length - 1
                ? 'goal'
                : 'checkpoint';
          } else if (
            isKuroshioAct4BuoysActive(
              kuroshioMysterySave.stage,
              islandWatercraftSim.mode,
              activeCourse.isChallenge,
            )
          ) {
            const nearestBuoy = findNearestUnclearedKuroshioBuoy(
              islandWatercraftSim.x,
              islandWatercraftSim.z,
              kuroshioMysterySave.clearedBuoyIds,
            );
            if (nearestBuoy) {
              out.targetGate.active = true;
              out.targetGate.x = nearestBuoy.buoy.x;
              out.targetGate.z = nearestBuoy.buoy.z;
              out.targetGate.kind = 'kuroshio_buoy';
            } else {
              out.targetGate.active = false;
            }
          } else {
            out.targetGate.active = false;
          }
        } else if (baysideCruiseSystem.isCruiseActive() && islandArea) {
          const shipYaw = islandArea.getShipPose(minimapPosScratch);
          out.playerX = minimapPosScratch.x;
          out.playerZ = minimapPosScratch.z;
          out.playerYaw = shipYaw;
          out.cameraYaw = tpsCamera.getYaw();
          out.isDriving = false;
          out.targetGate.active = false;
        } else {
          out.playerX = playerPos.x;
          out.playerZ = playerPos.z;
          out.playerYaw = playerController ? playerController.getYaw() : 0;
          out.cameraYaw = tpsCamera.getYaw();
          out.isDriving = false;
          out.targetGate.active = false;
        }
        out.drivableCount = 0;
        out.trafficCount = 0;
        out.policeCount = 0;
        out.wantedLevel = 0;
        out.coinCount = 0;
        out.timeAttackActive = false;
        out.missionTarget.active = false;
        out.scenicSpotCount = 0;
        out.dogCount = 0;
        return;
      }

      if (controlMode === 'vehicle' && activeVehicle) {
        activeVehicle.getPosition(minimapPosScratch);
        out.playerX = minimapPosScratch.x;
        out.playerZ = minimapPosScratch.z;
        out.playerYaw = activeVehicle.getYaw();
        out.isDriving = true;
      } else {
        out.playerX = playerPos.x;
        out.playerZ = playerPos.z;
        out.playerYaw = playerController ? playerController.getYaw() : 0;
        out.isDriving = false;
      }
      out.cameraYaw = tpsCamera.getYaw();

      let visibleDrivableCount = 0;
      const drivableCap = out.drivableVehicles.length;
      for (let i = 0; i < vehicleControllers.length; i += 1) {
        if (visibleDrivableCount >= drivableCap) break;
        const vc = vehicleControllers[i];
        if (vc.isGarageStored()) continue;
        vc.getPosition(minimapPosScratch);
        const slot = out.drivableVehicles[visibleDrivableCount];
        slot.id = vc.getId();
        slot.x = minimapPosScratch.x;
        slot.z = minimapPosScratch.z;
        slot.yaw = vc.getYaw();
        slot.isActive = vc === activeVehicle;
        slot.isWrecked = vc.isWrecked();
        slot.isBurning = vc.isBurning();
        visibleDrivableCount += 1;
      }
      out.drivableCount = visibleDrivableCount;

      minimapTrafficScratch.length = 0;
      trafficManager.appendVehicleObstacles(minimapTrafficScratch);
      const trafficLimit = Math.min(
        minimapTrafficScratch.length,
        out.trafficVehicles.length,
      );
      out.trafficCount = trafficLimit;
      for (let i = 0; i < trafficLimit; i += 1) {
        const tv = minimapTrafficScratch[i];
        const slot = out.trafficVehicles[i];
        slot.id = tv.id;
        slot.x = tv.x;
        slot.z = tv.z;
        slot.yaw = tv.yaw;
        slot.isActive = false;
      }

      out.policeCount = policeSystem
        ? policeSystem.fillMinimapVehicles(
            out.policeVehicles,
            out.policeVehicles.length,
          )
        : 0;
      out.wantedLevel = policeSystem ? policeSystem.getWantedLevel() : 0;

      out.coinCount = coinSystem.fillMinimapCoins(out.coins, out.coins.length);
      out.timeAttackActive = timeAttackSystem.isRunning();
      timeAttackSystem.fillMinimapTarget(out.targetGate);
      // 5-LOOP1: ミッション目的地ピン（ゼロアロケーション参照書き込み）
      missionLoopSystem.fillMinimapTarget(out.missionTarget);
      out.westNewTownBuildings = westNewTown.getMinimapBuildings();
      out.eastJapanStreetBuildings = eastJapanStreet.getMinimapBuildings();
      out.japaneseLandmarkBuildings = japaneseLandmarks.getMinimapBuildings();
      out.homeRect = playerHome.getMinimapRect();
      out.scenicSpotCount = streetLifeSystem.fillMinimapScenicSpots(
        out.scenicSpots,
        out.scenicSpots.length,
      );
      out.dogCount = dogSystem
        ? dogSystem.fillMinimapDogs(out.dogs, out.dogs.length)
        : 0;
    },
    setFullMapOpen: (open: boolean) => {
      fullMapOpen = open;
      if (open) {
        inputManager.clearAllInputs();
      }
    },
    unlockAudio: () => {
      soundManager.unlock();
    },
    toggleAudioMute: () => {
      const nextMuted = soundManager.toggleMute();
      currentSettings = sanitizeSettings({
        ...currentSettings,
        muted: nextMuted,
      });
      saveGameSettings(currentSettings);
      emitStatus();
      return nextMuted;
    },
    triggerBuddyPet: () => {
      if (isDisposed || !buddyManager) return;
      soundManager.unlock(false);
      if (buddyManager.triggerPet()) {
        emitStatus();
      }
    },
    triggerBuddyTalk: () => {
      if (isDisposed || !buddyManager) return;
      soundManager.unlock(false);
      if (buddyManager.triggerTalk()) {
        emitStatus();
      }
    },
    setBuddyEnabled: (enabled: boolean) => {
      if (isDisposed || !buddyManager) return;
      soundManager.unlock(false);
      buddyManager.setEnabled(enabled);
      emitStatus();
    },
    setBuddyExternalDirective: (directive: BuddyExternalDirective | null) => {
      if (isDisposed || !buddyManager) return;
      buddyManager.setExternalDirective(directive);
      emitStatus();
    },
    openVrLobby: () => {
      if (isDisposed || !vrSessionManager) return;
      if (activeWorldLinkNpcId !== null) {
        activeWorldLinkNpcId = null;
        takeshibaArea?.endNpcDialogue(null);
      }
      clearKuroshioToast(false);
      soundManager.unlock(false);
      vrSessionManager.openLobby();
      emitStatus();
    },
    closeVrLobby: () => {
      if (isDisposed || !vrSessionManager) return;
      vrSessionManager.closeLobby();
      emitStatus();
    },
    startVrStage: (stageId: VrStageId) => {
      if (isDisposed || !vrSessionManager) return;
      clearKuroshioToast(false);
      soundManager.unlock(false);
      vrSessionManager.startStage(stageId);
      emitStatus();
    },
    setVrAccessMode: (mode: VrAccessMode) => {
      if (isDisposed || !vrSessionManager) return;
      soundManager.unlock(false);
      vrSessionManager.setAccessMode(mode);
      emitStatus();
    },
    openVrGuardianModal: (targetMode: VrAccessMode) => {
      if (isDisposed || !vrSessionManager) return;
      soundManager.unlock(false);
      vrSessionManager.openGuardianModal(targetMode);
      emitStatus();
    },
    cancelVrGuardianModal: () => {
      if (isDisposed || !vrSessionManager) return;
      vrSessionManager.cancelGuardianModal();
      emitStatus();
    },
    submitVrGuardianAnswer: (answer: number) => {
      if (isDisposed || !vrSessionManager) {
        return { passed: false, message: 'VRシステムが準備できていません。' };
      }
      soundManager.unlock(false);
      const res = vrSessionManager.submitGuardianAnswer(answer);
      emitStatus();
      return res;
    },
    getVrGuardianChallenge: () => {
      if (isDisposed || !vrSessionManager) return null;
      return vrSessionManager.getCurrentGuardianChallenge();
    },
    activateVrTerminal: () => {
      if (isDisposed || !vrSessionManager) return;
      soundManager.unlock(false);
      if (vrSessionManager.activateStageTerminal()) {
        vrStageEnv?.triggerTerminalActivated();
      }
      emitStatus();
    },
    toggleVrStagePause: () => {
      if (isDisposed || !vrSessionManager) return;
      soundManager.unlock(false);
      vrSessionManager.toggleStagePause();
      emitStatus();
    },
    restartVrStage: () => {
      if (isDisposed || !vrSessionManager) return;
      soundManager.unlock(false);
      vrSessionManager.restartActiveStage();
      emitStatus();
    },
    abortVrStage: () => {
      if (isDisposed || !vrSessionManager) return;
      soundManager.unlock(false);
      vrSessionManager.abortActiveStage();
      emitStatus();
    },
    returnVrToLobby: () => {
      if (isDisposed || !vrSessionManager) return;
      soundManager.unlock(false);
      vrSessionManager.returnToLobbyFromResult();
      emitStatus();
    },
    exitVrToCity: () => {
      if (isDisposed || !vrSessionManager) return;
      soundManager.unlock(false);
      vrSessionManager.exitVrToCity();
      emitStatus();
    },
    dismissVrBanner: () => {
      if (isDisposed || !vrSessionManager) return;
      vrSessionManager.dismissBanner();
      emitStatus();
    },
    setVrCombatMoveInput: (x: number, y: number) => {
      if (isDisposed) return;
      inputManager.setTouchMove(x, y);
      vrCombatManager?.setMoveInput(x, y);
    },
    setVrCombatPulseFireHeld: (held: boolean) => {
      if (isDisposed || !vrCombatManager) return;
      if (held) {
        soundManager.unlock(false);
      }
      vrCombatManager.setPulseFireHeld(held);
      emitStatus();
    },
    triggerVrCombatDodge: () => {
      if (isDisposed || !vrCombatManager) return;
      soundManager.unlock(false);
      if (vrCombatManager.triggerDodge()) {
        emitStatus();
      }
    },
    triggerVrCombatZeroNova: () => {
      if (isDisposed || !vrCombatManager) return;
      soundManager.unlock(false);
      if (vrCombatManager.triggerZeroNova()) {
        emitStatus();
      }
    },
    toggleVrCombatLowStimulus: () => {
      if (isDisposed || !vrCombatManager) return;
      soundManager.unlock(false);
      vrCombatManager.setLowStimulus(!vrCombatManager.isLowStimulus());
      vrCombatManager.playUiClickSe();
      emitStatus();
    },
    openVrBriefing: () => {
      if (isDisposed || !vrSessionManager) return;
      soundManager.unlock(false);
      vrSessionManager.openBriefing();
      emitStatus();
    },
    openVrStoryTheater: (stageId: VrStageId) => {
      if (isDisposed || !vrSessionManager) return;
      soundManager.unlock(false);
      vrSessionManager.openStoryTheaterReplay(stageId);
      emitStatus();
    },
    completeVrStoryTheater: (skipped: boolean) => {
      if (isDisposed || !vrSessionManager) return;
      soundManager.unlock(false);
      vrSessionManager.completeStoryTheater(skipped);
      emitStatus();
    },
    closeVrStoryTheater: () => {
      if (isDisposed || !vrSessionManager) return;
      vrSessionManager.closeStoryTheaterToLobby();
      emitStatus();
    },
    closeVrBriefing: () => {
      if (isDisposed || !vrSessionManager) return;
      vrSessionManager.closeBriefing();
      emitStatus();
    },
    setVrStartWithTutorial: (enabled: boolean) => {
      if (isDisposed || !vrSessionManager) return;
      soundManager.unlock(false);
      vrSessionManager.setStartWithTutorial(enabled);
      emitStatus();
    },
    skipVrTutorial: () => {
      if (isDisposed || !vrCombatManager) return;
      soundManager.unlock(false);
      if (vrCombatManager.skipTutorial()) {
        emitStatus();
      }
    },
    startVrMainBattleFromTutorial: () => {
      if (isDisposed || !vrCombatManager) return;
      soundManager.unlock(false);
      if (vrCombatManager.proceedToMainBattleFromTutorial()) {
        emitStatus();
      }
    },
    skipVrDiveComms: () => {
      if (isDisposed || !vrCombatManager) return;
      soundManager.unlock(false);
      if (vrCombatManager.skipDiveComms()) {
        emitStatus();
      }
    },
    skipVrVsCard: () => {
      if (isDisposed || !vrCombatManager) return;
      soundManager.unlock(false);
      if (vrCombatManager.skipVsCard()) {
        emitStatus();
      }
    },
    selectVrCombatEvolution: (id: VrEvolutionId) => {
      if (isDisposed || !vrCombatManager) return;
      soundManager.unlock(false);
      if (vrCombatManager.selectEvolution(id)) {
        emitStatus();
      }
    },
    issueVrSingleCard: (dropId: string) => {
      if (isDisposed || !vrSessionManager) return null;
      soundManager.unlock(false);
      const res = vrSessionManager.issueSingleCard(dropId);
      emitStatus();
      return res;
    },
    issueVrBulkNrCards: () => {
      if (isDisposed || !vrSessionManager) return null;
      soundManager.unlock(false);
      const res = vrSessionManager.issueBulkNrCards();
      emitStatus();
      return res;
    },
    buyVrCardWithYen: (cardId: VrZCardId) => {
      if (isDisposed || !vrSessionManager) return null;
      soundManager.unlock(false);
      const res = vrSessionManager.buyCardWithYen(cardId);
      emitStatus();
      return res;
    },
    sellVrCardForYen: (cardId: VrZCardId) => {
      if (isDisposed || !vrSessionManager) return null;
      soundManager.unlock(false);
      const res = vrSessionManager.sellCardForYen(cardId);
      emitStatus();
      return res;
    },
    toggleEquipVrCard: (cardId: VrZCardId) => {
      if (isDisposed || !vrSessionManager) return null;
      soundManager.unlock(false);
      const res = vrSessionManager.toggleEquipCard(cardId);
      emitStatus();
      return res;
    },
    equipVrSuitItem: (itemId: VrSuitItemId) => {
      if (isDisposed || !vrSessionManager) return null;
      soundManager.unlock(false);
      const res = vrSessionManager.equipSuitItem(itemId);
      emitStatus();
      return res;
    },
    purchaseVrSuitItem: (itemId: VrSuitItemId) => {
      if (isDisposed || !vrSessionManager) return null;
      soundManager.unlock(false);
      const res = vrSessionManager.purchaseSuitItem(itemId);
      emitStatus();
      return res;
    },
    closeWorldLinkNpcModal: () => {
      if (isDisposed) return;
      if (activeWorldLinkNpcId !== null) {
        const closingId = activeWorldLinkNpcId;
        activeWorldLinkNpcId = null;
        takeshibaArea?.endNpcDialogue(closingId);
        inputManager.clearAllInputs();
        soundManager.playDialogueUiSe('close');
        emitStatus();
      }
    },
    claimOffBlazeReward: () => {
      if (isDisposed || !vrSessionManager) return null;
      soundManager.unlock(false);
      const res = vrSessionManager.claimOffBlazeReward();
      emitStatus();
      return res;
    },
    purchaseHiddenBrokerSuitItem: (itemId: VrSuitItemId) => {
      if (isDisposed || !vrSessionManager) return null;
      soundManager.unlock(false);
      const res = vrSessionManager.purchaseHiddenBrokerSuitItem(itemId);
      emitStatus();
      return res;
    },
    playVrLobbySe: (event: VrCombatSePayload) => {
      if (isDisposed || !vrSessionManager) return;
      soundManager.unlock(false);
      vrSessionManager.playLobbyUiSe(event);
    },
    dispose: () => {
      isDisposed = true;
      clearKuroshioToast(false);
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('orientationchange', handleResize);
      document.removeEventListener('visibilitychange', handleVisibilityResume);
      window.removeEventListener('pageshow', handlePageShow);
      canvas.removeEventListener(
        'webglcontextrestored',
        handleWebGlContextRestored,
      );
      inputManager.dispose();
      soundManager.dispose();

      playerOutfitAccessories?.dispose();
      playerOutfitAccessories = null;
      playerWetnessController?.dispose();
      playerWetnessController = null;
      if (loadedPlayer) {
        loadedPlayer.root.removeFromParent();
        loadedPlayer.dispose();
        loadedPlayer = null;
      }
      playerController = null;

      damageEffects.dispose();
      coinSystem.dispose();
      timeAttackSystem.dispose();
      missionLoopSystem.dispose();
      arrestCinematic?.dispose();
      arrestCinematic = null;
      policeSystem?.dispose();
      policeSystem = null;
      closeNpcDialogueInternal(false);
      vrCombatManager?.dispose();
      vrCombatManager = null;
      vrSessionManager?.dispose();
      vrSessionManager = null;
      vrStageEnv?.dispose();
      vrStageEnv = null;
      cityVrPromoBoard?.dispose();
      cityVrPromoBoard = null;
      buddyManager?.dispose();
      buddyManager = null;
      crowdNpcManager?.dispose();
      crowdNpcManager = null;
      pedestrianManager.dispose();
      dogSystem?.dispose();
      dogSystem = null;
      wildlifeSystem?.dispose();
      wildlifeSystem = null;
      trafficManager.dispose();
      propImpactSystem.dispose();
      trafficLights.dispose();
      streetLights.dispose();
      rainPuddles.dispose();
      weatherController?.dispose();
      weatherController = null;
      timeOfDayController?.dispose();
      timeOfDayController = null;
      scene.remove(playerHeadlightSpot);
      scene.remove(playerHeadlightSpot.target);

      for (const vcConfig of DRIVABLE_VEHICLES) {
        collisionWorld.removeCollider(vcConfig.id);
      }
      for (const v of loadedVehicles) {
        scene.remove(v.root);
        v.dispose();
      }
      loadedVehicles.length = 0;
      vehicleControllers.length = 0;
      drivableObstaclesPool.length = 0;
      activeVehicle = null;
      nearbyVehicle = null;

      playgroundPlaySystem.dispose();
      takeshibaArea?.dispose();
      takeshibaArea = null;
      islandArea?.dispose();
      islandArea = null;
      trainCabinView.dispose();
      cityTrainStation.dispose();
      disposeSharedTrainStationTemplate();
      eastJapanStreet.dispose();
      westNewTown.dispose();
      g2bGrass.dispose();
      g2Enhancements.dispose();
      cityKuroshioNewsBoard.dispose();
      playerHome.dispose();
      japaneseLandmarks.dispose();
      livingStreetProps?.dispose();
      livingStreetProps = null;
      cityLotExteriors.dispose();
      groundDetails?.dispose();
      groundDetails = null;
      japaneseProps.dispose();
      expandedWorld.dispose();
      cityBuilder.dispose();
      cityEnv.dispose();
      sharedPbr.dispose();
      disposeSharedVrPbrTextures();
      disposeSharedVehicleTemplates();
      rendererBundle.dispose();
      disposeLoaders();
    },
  };
}
