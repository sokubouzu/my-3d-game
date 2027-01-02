import { useCallback, useEffect, useRef, useState } from 'react';
import {
  startGameEngine,
  type EngineStatus,
  type GameEngineHandle,
  type IslandPlayStatusSnapshot,
} from './engine/scene';
import { createInitialBuddyStatusSnapshot } from './engine/buddyLogic';
import {
  COIN_PLACEMENTS,
  INITIAL_BANK_STATUS,
  INITIAL_BAYSIDE_CRUISE_STATUS,
  INITIAL_KONBINI_SHOP_STATUS,
  INITIAL_TRAIN_TRANSIT_STATUS,
  TIME_ATTACK_CHECKPOINTS,
  formatTimeAttackMs,
  formatYen,
} from './gameplay';
import type { BinocularZoomLevel } from './gameplay/islandBinocularsLogic';
import type { DebugWarpTargetId } from './gameplay/debugWarpLogic';
import { ISLAND_TREASURE_TOTAL_COUNT } from './gameplay/islandTreasureLogic';
import type { WatercraftModeId } from './gameplay/islandWatercraftLogic';
import {
  FISH_SPECIES_COUNT,
  countDiscoveredSpecies,
  createDefaultIslandFishingSave,
  type FishingBaitId,
  type FishingModalTab,
  type FishingRodId,
} from './gameplay/islandFishingLogic';
import { KUROSHIO_TOTAL_BUOYS } from './gameplay/kuroshioMysteryLogic';
import { WANTED_LEVEL_LABELS } from './police';
import { AtmModal } from './ui/AtmModal';
import { CruiseTicketModal } from './ui/CruiseTicketModal';
import { DebugHud } from './ui/DebugHud';
import { DialogueModal } from './ui/DialogueModal';
import { FullAreaMapModal } from './ui/FullAreaMapModal';
import { HomeGarageModal } from './ui/HomeGarageModal';
import { HowToPlayModal } from './ui/HowToPlayModal';
import { IslandBinocularsOverlay } from './ui/IslandBinocularsOverlay';
import { IslandFishingHud } from './ui/IslandFishingHud';
import { IslandFishingModal } from './ui/IslandFishingModal';
import { IslandTreasureBookModal } from './ui/IslandTreasureBookModal';
import { IslandWatercraftHud } from './ui/IslandWatercraftHud';
import { IslandWatercraftModal } from './ui/IslandWatercraftModal';
import { KuroshioEventModal } from './ui/KuroshioEventModal';
import { KuroshioNewspaperModal } from './ui/KuroshioNewspaperModal';
import { KuroshioTvNewsModal } from './ui/KuroshioTvNewsModal';
import { KuroshioNotebookModal } from './ui/KuroshioNotebookModal';
import { KuroshioVaultPuzzleModal } from './ui/KuroshioVaultPuzzleModal';
import { KonbiniShopModal } from './ui/KonbiniShopModal';
import type {
  PaymentPracticeCompletionPayload,
  PaymentPracticeSeKind,
} from './ui/paymentPractice';
import { MissionLoopModal } from './ui/MissionLoopModal';
import { Minimap, type MinimapSnapshot } from './ui/Minimap';
import { PauseMenuModal } from './ui/PauseMenuModal';
import { SettingsModal } from './ui/SettingsModal';
import { TitleScreen } from './ui/TitleScreen';
import { TouchControls } from './ui/TouchControls';
import { TrainTicketModal } from './ui/TrainTicketModal';
import { INITIAL_NPC_DIALOGUE_STATUS } from './data/npcDialogues';
import type {
  CustomHornId,
  CustomPaintId,
  HomeSpawnPreference,
  PlayerOutfitId,
} from './systems/saveSystem';
import {
  createDefaultSettings,
  type GameSettingsV1,
} from './systems/settingsSystem';
import { createEmptyTitleSaveSummary } from './systems/titleState';
import {
  computeDistanceMeters,
  formatDistanceMeters,
  hasArrivedAtDestinationPin,
  type MapAreaId,
  type MapDestinationPin,
} from './world/mapPoiRegistry';
import { TIME_OF_DAY_LABELS, type TimeOfDayMode } from './world/timeOfDay';
import { WEATHER_LABELS } from './world/weather';
import type { BaysideCruiseCourseId } from './world/takeshibaBaysideConfig';
import { VrArenaUiLayer } from './ui/VrArenaModals';
import { VrWorldLinkNpcModal } from './ui/VrWorldLinkNpcModal';
import { VrCombatHud } from './ui/VrCombatHud';
import {
  createInitialZeroFrontierStatus,
  type VrAccessMode,
  type VrStageId,
  type VrSuitItemId,
  type VrZCardId,
} from './vr/vrTypes';
import {
  createInitialVrCombatHudSnapshot,
  type VrCombatSePayload,
  type VrEvolutionId,
} from './vr/vrCombatTypes';
import { buildAriaReceptionDialogue } from './vr/vrCombatLogic';

const INITIAL_ISLAND_PLAY_STATUS: IslandPlayStatusSnapshot = {
  discoveredIds: [],
  discoveredCount: 0,
  totalCount: ISLAND_TREASURE_TOTAL_COUNT,
  completionBonusClaimed: false,
  sensorEnabled: true,
  sensorBand: 'idle',
  sensorDistanceMeters: null,
  sensorLabel: 'さがしてみよう',
  nearbyTreasureId: null,
  nearbyTreasureName: '',
  nearbyTreasureVerb: '',
  bookOpen: false,
  discoveryCard: null,
  nearbyBinoculars: false,
  binocularsActive: false,
  binocularsZoom: 1,
  binocularsHeadingDeg: 0,
  binocularsCardinal: 'きた',
  binocularsLandmark: null,
  watercraft: {
    nearbyDock: false,
    menuOpen: false,
    riding: false,
    mode: 'free_ride',
    courseTitle: 'フリーライド',
    isChallenge: false,
    elapsedMs: 0,
    currentRingIndex: 0,
    totalRings: 0,
    combo: 0,
    maxCombo: 0,
    speedKmh: 0,
    boostGauge: 60,
    isBoosting: false,
    isDrifting: false,
    sharkWarningLevel: 0,
    sharkThreatStage: 'none',
    sharkAttackGauge: 0,
    sharkAttackPhase: 'none',
    sharkGameOver: null,
    nearDockReturn: false,
    isAirborne: false,
    jumpHeightMeters: 0,
    airBonusTier: 'none',
    airBonusLabel: '',
    airBonusBoostGain: 0,
    airBonusAirTimeSec: 0,
    nextRingIsAerial: false,
    result: null,
    records: {
      bestTimesMs: {},
      bestRanks: {},
      firstSBonusClaimed: {},
    },
  },
  fishing: {
    nearbyKind: 'none',
    nearbySpotId: null,
    nearbySpotLabel: '',
    active: false,
    spotId: 'pier',
    spotLabel: 'もくぞう さんばし',
    phase: 'aim',
    aimYawOffset: 0,
    castPower01: 0,
    naburaActive: false,
    naburaSpotId: 'beach',
    naburaSpotLabel: 'しらさな ビーチ',
    naburaDirectHit: false,
    biteTimerRatio: 0,
    fishDistanceM: 0,
    fishMaxDistanceM: 0,
    lineTension: 0,
    isThrashing: false,
    isKuroshioBottleHooked: false,
    sharkThrillActive: false,
    catchReveal: null,
    failReason: 'none',
    metalJigLost: false,
    modalTab: 'none',
    equippedRodId: null,
    sessionRentalRodId: null,
    equippedBaitId: 'isomi',
    save: createDefaultIslandFishingSave(),
    foodBuff: null,
  },
  kuroshio: {
    stage: 'not_started',
    discoveredClueIds: [],
    foundFragments: [],
    clearedBuoyIds: [],
    compassUnlocked: false,
    watercraftGoldSkin: false,
    completedAtIso: null,
    act4BuoysActive: false,
    nearestBuoyDistMeters: null,
    notebookOpen: false,
    puzzleOpen: false,
    unlockCinematicActive: false,
    newspaperOpen: false,
    newspaperAnimateSpin: false,
    newsTickerText: null,
    tvNewsOpen: false,
    tvNewsSceneIndex: 0,
    eventModal: null,
    nearbyKind: 'none',
    nearbyLabel: '',
    nearbyVerb: '',
    binocularLock: {
      mode: 'none',
      progress01: 0,
      badgeLabel: '',
      message: '',
      subMessage: '',
    },
    toastMessage: null,
  },
};

function createInitialStatus(): EngineStatus {
  return {
  isWebGL2: false,
  dpr: 1.0,
  dracoReady: false,
  fps: 0,
  controlMode: 'foot',
  canEnterVehicle: false,
  canExitVehicle: false,
  activeVehicleName: null,
  activeVehicleType: null,
  activeVehicleDamageImmune: false,
  nearbyVehicleName: null,
  vehicleSpeedKmh: 0,
  vehicleGear: 'P',
  vehicleSpeedMode: 'CITY',
  vehicleSpeedLimitKmh: 45,
  vehicleHp: 100,
  vehicleDamageState: 'intact',
  vehicleBurnRemainingSec: 0,
  ejectDamageFlashTimeMs: 0,
  vehicleAlertMessage: null,
  vehicleAlertTone: 'info',
  playerLoaded: false,
  playerError: null,
  playerHeight: 0,
  jointCount: 0,
  playerState: 'idle',
  animationName: 'Loading...',
  speed: 0,
  position: { x: 0, y: 0, z: 0 },
  cityLoadedCount: 0,
  cityTotalCount: 0,
  cityFailedCount: 0,
  colliderCount: 0,
  envStatus: {
    asphalt: 'procedural',
    pavement: 'procedural',
    sky: 'procedural',
  },
  heroVehicleLoaded: false,
  heroVehicleError: null,
  heroVehicleWheels: 0,
  drivableVehicleCount: 0,
  drivableVehicleTotal: 6,
  trafficLoadedCount: 0,
  trafficTotalCount: 4,
  pedestrianLoadedCount: 0,
  pedestrianActivePoolCount: 0,
  pedestrianTotalCount: 28,
  dogLoadedCount: 0,
  dogTotalCount: 3,
  skyBirdCount: 16,
  pigeonCount: 12,
  trafficLightLabel: '南北:青 / 東西:赤',
  audioMuted: false,
  audioUnlocked: false,
  timeOfDay: 'day',
  weather: 'sunny',
  coins: {
    totalCollected: 0,
    fieldCollectedCount: 0,
    totalFieldCoins: COIN_PLACEMENTS.length,
    lastCollectTimeMs: 0,
  },
  timeAttack: {
    mode: 'idle',
    elapsedMs: 0,
    currentGateIndex: 0,
    totalGates: TIME_ATTACK_CHECKPOINTS.length,
    remainingGates: TIME_ATTACK_CHECKPOINTS.length,
    currentGateLabel: 'START',
    lastClearTimeMs: null,
    bestTimeMs: null,
    isNewRecord: false,
    clearCount: 0,
  },
  wallet: {
    balance: 1000,
    lastDelta: 0,
    lastDeltaTimeMs: 0,
  },
  police: {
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
  policeAlertMessage: null,
  policeAlertTone: 'info',
  arrestCinematic: {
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
  streetLife: {
    promptKind: 'none',
    promptLabel: '',
    promptSubLabel: '',
    promptTargetId: null,
    isSittingOnBench: false,
    activeBenchLabel: null,
    drinkBuffRemainingSec: 0,
    drinkBuffDurationSec: 30,
    discoveredSpotCount: 0,
    totalSpotCount: 8,
    toastMessage: null,
    toastSubText: null,
    toastTone: 'spot',
  },
  playground: {
    isPlaying: false,
    activeKind: null,
    activeLabel: null,
    activePhase: 'idle',
    actionButtonLabel: '',
    actionButtonSub: '',
    canExitNow: false,
    bannerText: null,
    promptKind: null,
    promptLabel: '',
    promptSubLabel: '',
    promptAnchorId: null,
    promptDistance: Infinity,
  },
  homeGarage: {
    promptKind: 'none',
    promptLabel: '',
    promptSubLabel: '',
    activeModal: 'none',
    isInsideHome: false,
    isInsideGarage: false,
    isOnSecondFloor: false,
    isShoesOff: false,
    isSittingOnHomeSeat: false,
    activeHomeSeatLabel: null,
    isShowerActive: false,
    showerProgress01: 0,
    refreshBuffRemainingSec: 0,
    refreshBuffDurationSec: 60,
    selectedOutfitId: 'default',
    restFadeOpacity: 0,
    isRestingFade: false,
    hasSavedData: false,
    lastSavedAtLabel: '未セーブ',
    spawnPreference: 'city_center',
    slots: [
      { index: 0, occupied: false, isActive: false, vehicleId: null, displayName: '', vehicleType: null, savedAtLabel: '' },
      { index: 1, occupied: false, isActive: false, vehicleId: null, displayName: '', vehicleType: null, savedAtLabel: '' },
      { index: 2, occupied: false, isActive: false, vehicleId: null, displayName: '', vehicleType: null, savedAtLabel: '' },
      { index: 3, occupied: false, isActive: false, vehicleId: null, displayName: '', vehicleType: null, savedAtLabel: '' },
    ],
    storedCount: 0,
    maxSlots: 4,
    activeSlotIndex: null,
    storableVehicleId: null,
    storableVehicleName: null,
    storableVehicleType: null,
    storableVehiclePaintable: false,
    storableAlreadySlotIndex: null,
    toastMessage: null,
    toastSubText: null,
    toastTone: 'save',
  },
  missionLoop: {
    modalOpen: false,
    activeMissionKind: 'none',
    activeMissionId: null,
    activeMissionTitle: '',
    nextDestinationLabel: '',
    currentStepIndex: 0,
    totalSteps: 0,
    remainingSec: 0,
    awaitingBusBoard: false,
    busStopProgress01: 0,
    inBusStopZone: false,
    distanceToTargetMeters: 0,
    deliveryClears: 0,
    busClears: 0,
    timeAttackClears: 0,
    totalClears: 0,
    totalEarnedYen: 0,
    bestTimeAttackMs: null,
    cityRankLevel: 1,
    cityRankTitle: '',
    cityRankBadge: '',
    nextRankTitle: null,
    nextRankProgress01: 0,
    unlockedItemIds: [],
    selectedPaintId: 'default',
    selectedHornId: 'standard',
    hasCarDeliveryPerk: false,
    achievements: [],
    toastMessage: null,
    toastSubText: null,
    toastTone: 'mission',
  },
  appScreenMode: 'title',
  hasActiveSession: false,
  settings: createDefaultSettings(),
  titleSaveSummary: createEmptyTitleSaveSummary(),
  npcDialogue: INITIAL_NPC_DIALOGUE_STATUS,
  bank: INITIAL_BANK_STATUS,
  konbiniShop: INITIAL_KONBINI_SHOP_STATUS,
  trainTransit: INITIAL_TRAIN_TRANSIT_STATUS,
  baysideCruise: INITIAL_BAYSIDE_CRUISE_STATUS,
  islandPlay: INITIAL_ISLAND_PLAY_STATUS,
  buddy: createInitialBuddyStatusSnapshot(),
  zeroFrontier: createInitialZeroFrontierStatus(),
  vrCombat: createInitialVrCombatHudSnapshot(),
  activeWorldLinkNpcId: null,
  };
}

export function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<GameEngineHandle | null>(null);
  const [status, setStatus] = useState<EngineStatus>(createInitialStatus);
  const [activeSubModal, setActiveSubModal] = useState<
    'none' | 'settings' | 'guide'
  >('none');
  const [fullMapOpen, setFullMapOpen] = useState(false);
  const [destinationPin, setDestinationPin] = useState<MapDestinationPin | null>(
    null,
  );
  const [pinArrivalToast, setPinArrivalToast] = useState<{
    label: string;
    id: number;
  } | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const handle = startGameEngine(canvas, setStatus);
    engineRef.current = handle;

    // PHASE 5-QA: SoundManager 自身が window に pointerdown/touchend/touchstart/keydown の
    // 常設グローバルリスナーを登録し、iPad Safari/Chrome WebKit のアンロックおよびタブ復帰を再試行する。
    return () => {
      engineRef.current = null;
      handle.dispose();
    };
  }, []);

  // FIX-ZF-VISUAL-LIGHT-ZOOM: iPadOS WebKit（Chrome on iPadOS 含む）のピンチズーム＆ダブルタップ拡大を
  // アプリ常駐で完全抑止（VR 中に TouchControls がアンマウントされても継続有効、マルチタッチ戦闘＆モーダル縦スクロールは保護）
  useEffect(() => {
    const isScrollableOrFormTarget = (target: EventTarget | null): boolean => {
      let node: HTMLElement | null =
        target instanceof HTMLElement ? target : null;
      while (node) {
        const tag = node.tagName;
        if (
          tag === 'INPUT' ||
          tag === 'TEXTAREA' ||
          tag === 'SELECT' ||
          node.isContentEditable ||
          node.dataset.allowScroll === 'true'
        ) {
          return true;
        }
        const style = window.getComputedStyle(node);
        const overflowY = style.overflowY;
        if (
          (overflowY === 'auto' || overflowY === 'scroll') &&
          node.scrollHeight > node.clientHeight + 2
        ) {
          return true;
        }
        node = node.parentElement;
      }
      return false;
    };

    const isDirectGameControlTarget = (target: EventTarget | null): boolean => {
      let node: HTMLElement | null =
        target instanceof HTMLElement ? target : null;
      while (node) {
        if (
          node.tagName === 'CANVAS' ||
          node.dataset.gameTouchControl === 'true' ||
          node.classList.contains('touch-layer') ||
          node.classList.contains('camera-drag-zone') ||
          node.classList.contains('virtual-stick-base')
        ) {
          return true;
        }
        node = node.parentElement;
      }
      return false;
    };

    const preventWebKitGesture = (event: Event): void => {
      event.preventDefault();
    };

    const handleMultiTouchMove = (event: TouchEvent): void => {
      if (event.touches.length >= 2 && !isScrollableOrFormTarget(event.target)) {
        event.preventDefault();
      }
    };

    let lastTouchEndMs = 0;
    let lastTouchEndX = 0;
    let lastTouchEndY = 0;

    const handleDoubleTapGuard = (event: TouchEvent): void => {
      if (event.touches.length !== 0 || event.changedTouches.length !== 1) {
        return;
      }
      const touch = event.changedTouches[0];
      const now = performance.now();
      const dt = now - lastTouchEndMs;
      const dist = Math.hypot(
        touch.clientX - lastTouchEndX,
        touch.clientY - lastTouchEndY,
      );
      lastTouchEndMs = now;
      lastTouchEndX = touch.clientX;
      lastTouchEndY = touch.clientY;

      if (
        dt > 0 &&
        dt <= 320 &&
        dist <= 56 &&
        !isScrollableOrFormTarget(event.target) &&
        isDirectGameControlTarget(event.target)
      ) {
        event.preventDefault();
      }
    };

    const handleDblClickGuard = (event: MouseEvent): void => {
      if (
        !isScrollableOrFormTarget(event.target) &&
        isDirectGameControlTarget(event.target)
      ) {
        event.preventDefault();
      }
    };

    const resetViewportScroll = (): void => {
      window.scrollTo(0, 0);
    };

    window.addEventListener('gesturestart', preventWebKitGesture, {
      passive: false,
    });
    window.addEventListener('gesturechange', preventWebKitGesture, {
      passive: false,
    });
    window.addEventListener('gestureend', preventWebKitGesture, {
      passive: false,
    });
    document.addEventListener('touchmove', handleMultiTouchMove, {
      passive: false,
    });
    document.addEventListener('touchend', handleDoubleTapGuard, {
      passive: false,
    });
    document.addEventListener('dblclick', handleDblClickGuard, {
      passive: false,
    });
    window.addEventListener('resize', resetViewportScroll);
    window.addEventListener('orientationchange', resetViewportScroll);
    const visualViewport = window.visualViewport;
    visualViewport?.addEventListener('resize', resetViewportScroll);
    visualViewport?.addEventListener('scroll', resetViewportScroll);

    return () => {
      window.removeEventListener('gesturestart', preventWebKitGesture);
      window.removeEventListener('gesturechange', preventWebKitGesture);
      window.removeEventListener('gestureend', preventWebKitGesture);
      document.removeEventListener('touchmove', handleMultiTouchMove);
      document.removeEventListener('touchend', handleDoubleTapGuard);
      document.removeEventListener('dblclick', handleDblClickGuard);
      window.removeEventListener('resize', resetViewportScroll);
      window.removeEventListener('orientationchange', resetViewportScroll);
      visualViewport?.removeEventListener('resize', resetViewportScroll);
      visualViewport?.removeEventListener('scroll', resetViewportScroll);
    };
  }, []);

  const handleMoveChange = useCallback((x: number, y: number) => {
    engineRef.current?.setTouchMove(x, y);
  }, []);

  const handleLookDelta = useCallback((dx: number, dy: number) => {
    engineRef.current?.addLookDelta(dx, dy);
  }, []);

  const handleSprintChange = useCallback((active: boolean) => {
    engineRef.current?.setTouchSprint(active);
  }, []);

  const handleJump = useCallback(() => {
    engineRef.current?.triggerJump();
  }, []);

  const handleInteract = useCallback(() => {
    engineRef.current?.triggerInteract();
  }, []);

  const handleVehicleSteerChange = useCallback((steer: number) => {
    engineRef.current?.setTouchVehicleSteer(steer);
  }, []);

  const handleVehicleThrottleChange = useCallback((throttle: number) => {
    engineRef.current?.setTouchVehicleThrottle(throttle);
  }, []);

  const handleVehicleBrakeChange = useCallback((brake: number) => {
    engineRef.current?.setTouchVehicleBrake(brake);
  }, []);

  const handleCycleVehicleSpeedMode = useCallback(() => {
    engineRef.current?.cycleVehicleSpeedMode();
  }, []);

  const handleRingBicycleBell = useCallback(() => {
    engineRef.current?.triggerBicycleBell();
  }, []);

  const handleStreetInteract = useCallback(() => {
    engineRef.current?.triggerStreetInteract();
  }, []);

  const handlePlaygroundInteract = useCallback(() => {
    engineRef.current?.triggerPlaygroundInteract();
  }, []);

  const handlePlaygroundActionChange = useCallback((active: boolean) => {
    engineRef.current?.setTouchPlaygroundAction(active);
  }, []);

  const handleHorn = useCallback(() => {
    engineRef.current?.triggerHorn();
  }, []);

  const handleGetMinimapSnapshot = useCallback((out: MinimapSnapshot) => {
    engineRef.current?.getMinimapSnapshot(out);
  }, []);

  const handleToggleAudioMute = useCallback(() => {
    engineRef.current?.toggleAudioMute();
  }, []);

  const handleCycleTimeOfDay = useCallback(() => {
    engineRef.current?.cycleTimeOfDay();
  }, []);

  const handleCycleWeather = useCallback(() => {
    engineRef.current?.cycleWeather();
  }, []);

  const handleRespawnCoins = useCallback(() => {
    engineRef.current?.respawnCoins();
  }, []);

  const handleAbortTimeAttack = useCallback(() => {
    engineRef.current?.abortTimeAttack();
  }, []);

  const handleRetryTimeAttack = useCallback(() => {
    engineRef.current?.retryTimeAttack();
  }, []);

  const handleDismissTimeAttackResult = useCallback(() => {
    engineRef.current?.dismissTimeAttackResult();
  }, []);

  const handleRecoverVehicle = useCallback(() => {
    engineRef.current?.recoverActiveVehicle();
  }, []);

  const handleContinueArrestResult = useCallback(() => {
    engineRef.current?.continueArrestResult();
  }, []);

  const handleHomeGarageInteract = useCallback(() => {
    engineRef.current?.triggerHomeGarageInteract();
  }, []);

  const handleCloseHomeGarageModal = useCallback(() => {
    engineRef.current?.closeHomeGarageModal();
  }, []);

  const handleSelectOutfit = useCallback((outfitId: PlayerOutfitId) => {
    engineRef.current?.selectPlayerOutfit(outfitId);
  }, []);

  const handlePreviewOutfit = useCallback((outfitId: PlayerOutfitId | null) => {
    engineRef.current?.previewPlayerOutfit(outfitId);
  }, []);

  const handleRestAtHomeBed = useCallback(
    (mode: TimeOfDayMode, label: string) => {
      engineRef.current?.restAtHomeBed(mode, label);
    },
    [],
  );

  const handleSaveGameAtHome = useCallback(() => {
    engineRef.current?.saveGameAtHome();
  }, []);

  const handleChangeHomeSpawnPref = useCallback((pref: HomeSpawnPreference) => {
    engineRef.current?.setHomeSpawnPreference(pref);
  }, []);

  const handleResetHomeSave = useCallback(() => {
    setDestinationPin(null);
    setPinArrivalToast(null);
    engineRef.current?.resetHomeSaveData();
  }, []);

  const handleStoreGarageVehicleInSlot = useCallback(
    (slotIndex: number | null) => {
      engineRef.current?.storeGarageVehicleInSlot(slotIndex);
    },
    [],
  );

  const handleActivateGarageSlot = useCallback((slotIndex: number) => {
    engineRef.current?.activateGarageSlot(slotIndex);
  }, []);

  const handleClearGarageSlot = useCallback((slotIndex: number) => {
    engineRef.current?.clearGarageSlot(slotIndex);
  }, []);

  const handleTeleportToHome = useCallback(() => {
    engineRef.current?.teleportToHome();
  }, []);

  // PHASE 5-LOOP1: 統合ミッション＆アンロック／カスタムペイント／マイカー呼び出し
  const handleOpenMissionModal = useCallback(() => {
    engineRef.current?.openMissionModal();
  }, []);
  const handleCloseMissionModal = useCallback(() => {
    engineRef.current?.closeMissionModal();
  }, []);
  const handleStartDelivery = useCallback((missionId: string) => {
    engineRef.current?.startDeliveryMission(missionId);
  }, []);
  const handleStartBus = useCallback((missionId: string) => {
    engineRef.current?.startBusMission(missionId);
  }, []);
  const handleStartTimeAttackFromMission = useCallback(() => {
    engineRef.current?.startTimeAttackFromMission();
  }, []);
  const handleAbortActiveMission = useCallback(() => {
    engineRef.current?.abortActiveMission();
  }, []);
  const handleSelectOrBuyPaint = useCallback((paintId: CustomPaintId) => {
    engineRef.current?.selectOrPurchasePaint(paintId);
  }, []);
  const handlePreviewPaint = useCallback((paintId: CustomPaintId | null) => {
    engineRef.current?.previewCustomPaint(paintId);
  }, []);
  const handleSelectOrBuyHorn = useCallback((hornId: CustomHornId) => {
    engineRef.current?.selectOrPurchaseHorn(hornId);
  }, []);
  const handlePreviewHorn = useCallback((hornId: CustomHornId) => {
    engineRef.current?.previewCustomHorn(hornId);
  }, []);
  const handleBuyCarDeliveryPerk = useCallback(() => {
    engineRef.current?.purchaseCarDeliveryPerk();
  }, []);
  const handleCallMyCar = useCallback(() => {
    engineRef.current?.callMyGarageCar();
  }, []);

  // PHASE 5-UI1: タイトル・ポーズ・設定・操作ガイド制御
  const handleStartContinue = useCallback(() => {
    setActiveSubModal('none');
    engineRef.current?.startContinueGame();
  }, []);
  const handleStartNewGame = useCallback(() => {
    setActiveSubModal('none');
    setFullMapOpen(false);
    setDestinationPin(null);
    setPinArrivalToast(null);
    engineRef.current?.startNewGame();
  }, []);
  const handleOpenPauseMenu = useCallback(() => {
    setActiveSubModal('none');
    setFullMapOpen(false);
    engineRef.current?.openPauseMenu();
  }, []);
  const handleResumeFromPause = useCallback(() => {
    setActiveSubModal('none');
    engineRef.current?.resumeFromPause();
  }, []);
  const handleReturnToTitle = useCallback(() => {
    setActiveSubModal('none');
    setFullMapOpen(false);
    setDestinationPin(null);
    setPinArrivalToast(null);
    engineRef.current?.returnToTitle();
  }, []);
  const handleUpdateSettings = useCallback(
    (patch: Partial<Omit<GameSettingsV1, 'version'>>) => {
      engineRef.current?.updateSettings(patch);
    },
    [],
  );
  const handleOpenSettings = useCallback(() => {
    setActiveSubModal('settings');
  }, []);
  const handleOpenGuide = useCallback(() => {
    setActiveSubModal('guide');
  }, []);
  const handleCloseSubModal = useCallback(() => {
    setActiveSubModal('none');
  }, []);

  // PHASE 5-NPC3a: 一般市民NPC近接会話ハンドラ
  const handleNpcTalk = useCallback(() => {
    engineRef.current?.triggerNpcTalk();
  }, []);
  const handleAdvanceNpcDialogue = useCallback(() => {
    engineRef.current?.advanceNpcDialogue();
  }, []);
  const handleSelectNpcDialogueChoice = useCallback((choiceIndex: number) => {
    engineRef.current?.selectNpcDialogueChoice(choiceIndex);
  }, []);
  const handleCloseNpcDialogue = useCallback(() => {
    engineRef.current?.closeNpcDialogue();
  }, []);

  // PHASE 5-ATM1: 北通りコンビニ店内 ATM 操作ハンドラ
  const handleAtmInteract = useCallback(() => {
    engineRef.current?.triggerAtmInteract();
  }, []);
  const handleCloseAtmModal = useCallback(() => {
    engineRef.current?.closeAtmModal();
  }, []);
  const handleDepositToBank = useCallback((amount: number) => {
    engineRef.current?.depositToBank(amount);
  }, []);
  const handleWithdrawFromBank = useCallback((amount: number) => {
    engineRef.current?.withdrawFromBank(amount);
  }, []);

  // PHASE 5-KONBINI2 / 5-KONBINI3a: 北通りコンビニ 棚選択・買い物カゴ・レジ精算＆もちもの操作ハンドラ
  const handleKonbiniShelfInteract = useCallback(() => {
    engineRef.current?.triggerKonbiniShelfInteract();
  }, []);
  const handleKonbiniShopInteract = useCallback(() => {
    engineRef.current?.triggerKonbiniShopInteract();
  }, []);
  const handleCloseKonbiniShopModal = useCallback(() => {
    engineRef.current?.closeKonbiniShopModal();
  }, []);
  const handleAddKonbiniBasketItem = useCallback((itemId: string) => {
    engineRef.current?.addKonbiniBasketItem(itemId);
  }, []);
  const handleRemoveKonbiniBasketItem = useCallback((itemId: string) => {
    engineRef.current?.removeKonbiniBasketItem(itemId);
  }, []);
  const handleCheckoutKonbiniBasket = useCallback(() => {
    engineRef.current?.checkoutKonbiniBasket({ mode: 'standard' });
  }, []);
  const handleCheckoutKonbiniWithPractice = useCallback(
    (payload: PaymentPracticeCompletionPayload) => {
      engineRef.current?.checkoutKonbiniBasket({
        mode: 'math_practice',
        tenderYen: payload.tenderYen,
        practiceBonusYen: payload.bonusYen,
        practiceChallengeKind: payload.challengeKind,
      });
    },
    [],
  );
  const handleTogglePaymentPracticeMode = useCallback((enabled: boolean) => {
    engineRef.current?.playPaymentPracticeSe('tap');
    engineRef.current?.updateSettings({ paymentPracticeMode: enabled });
  }, []);
  const handlePlayPaymentPracticeSe = useCallback(
    (kind: PaymentPracticeSeKind) => {
      engineRef.current?.playPaymentPracticeSe(kind);
    },
    [],
  );
  const handleUseKonbiniItem = useCallback((itemId: string) => {
    engineRef.current?.useKonbiniItem(itemId);
  }, []);
  const handleTrainInteract = useCallback(() => {
    engineRef.current?.triggerTrainInteract();
  }, []);
  const handleCloseTrainTicketModal = useCallback(() => {
    engineRef.current?.closeTrainTicketModal();
  }, []);
  const handlePurchaseTrainTicketDirect = useCallback(() => {
    engineRef.current?.purchaseTrainTicketDirect();
  }, []);
  const handlePurchaseTrainTicketWithPractice = useCallback(
    (payload: PaymentPracticeCompletionPayload) => {
      engineRef.current?.purchaseTrainTicketWithPractice(payload);
    },
    [],
  );
  const handleIssueFreeReturnPass = useCallback(() => {
    engineRef.current?.issueFreeReturnTrainTicket();
  }, []);
  const handleSkipTrainCabin = useCallback(() => {
    engineRef.current?.skipTrainCabinRide();
  }, []);
  const handleCruiseInteract = useCallback(() => {
    engineRef.current?.triggerCruiseInteract();
  }, []);
  const handleCloseCruiseTicketModal = useCallback(() => {
    engineRef.current?.closeCruiseTicketModal();
  }, []);
  const handleSelectCruiseCourse = useCallback(
    (courseId: BaysideCruiseCourseId) => {
      engineRef.current?.selectCruiseCourse(courseId);
    },
    [],
  );
  const handlePurchaseCruiseTicketDirect = useCallback(
    (courseId: BaysideCruiseCourseId) => {
      engineRef.current?.purchaseCruiseTicketDirect(courseId);
    },
    [],
  );
  const handlePurchaseCruiseTicketWithPractice = useCallback(
    (
      payload: PaymentPracticeCompletionPayload,
      courseId: BaysideCruiseCourseId,
    ) => {
      engineRef.current?.purchaseCruiseTicketWithPractice(payload, courseId);
    },
    [],
  );
  const handleCaptureCruisePhoto = useCallback(() => {
    engineRef.current?.captureCruisePhoto();
  }, []);
  const handleDismissCruiseResultBanner = useCallback(() => {
    engineRef.current?.dismissCruiseResultBanner();
  }, []);
  const handleToggleCruiseCameraMode = useCallback(() => {
    engineRef.current?.toggleCruiseCameraMode();
  }, []);
  const handleReturnCruiseToPort = useCallback(() => {
    engineRef.current?.returnCruiseToPort();
  }, []);
  const handleIssueFreeIslandReturnTicket = useCallback(() => {
    engineRef.current?.issueFreeIslandReturnTicket();
  }, []);
  const handleSkipSeaVoyage = useCallback(() => {
    engineRef.current?.skipSeaVoyage();
  }, []);
  const handleToggleIslandSensor = useCallback(() => {
    engineRef.current?.toggleIslandTreasureSensor();
  }, []);
  const handleOpenIslandBook = useCallback(() => {
    engineRef.current?.openIslandTreasureBook();
  }, []);
  const handleCloseIslandBook = useCallback(() => {
    engineRef.current?.closeIslandTreasureBook();
  }, []);
  const handleDismissIslandCard = useCallback(() => {
    engineRef.current?.dismissIslandTreasureCard();
  }, []);
  const handleInspectIslandTreasure = useCallback(() => {
    engineRef.current?.inspectNearbyIslandTreasure();
  }, []);
  const handleEnterIslandBinoculars = useCallback(() => {
    engineRef.current?.enterIslandBinoculars();
  }, []);
  const handleExitIslandBinoculars = useCallback(() => {
    engineRef.current?.exitIslandBinoculars();
  }, []);
  const handleSetIslandBinocularsZoom = useCallback(
    (zoom: BinocularZoomLevel) => {
      engineRef.current?.setIslandBinocularsZoom(zoom);
    },
    [],
  );
  const handlePanIslandBinoculars = useCallback(
    (deltaYawRad: number, deltaPitchRad: number) => {
      engineRef.current?.panIslandBinoculars(deltaYawRad, deltaPitchRad);
    },
    [],
  );
  const handleOpenKuroshioNotebook = useCallback(() => {
    engineRef.current?.openKuroshioNotebook();
  }, []);
  const handleCloseKuroshioNotebook = useCallback(() => {
    engineRef.current?.closeKuroshioNotebook();
  }, []);
  const handleDismissKuroshioEventModal = useCallback(
    (openNotebookAfter?: boolean) => {
      engineRef.current?.dismissKuroshioEventModal(openNotebookAfter);
    },
    [],
  );
  const handleInteractKuroshio = useCallback(() => {
    engineRef.current?.interactNearbyKuroshioObject();
  }, []);
  const handleCloseKuroshioVaultPuzzle = useCallback(() => {
    engineRef.current?.closeKuroshioVaultPuzzle();
  }, []);
  const handlePlayKuroshioPuzzleSe = useCallback(
    (kind: 'tap' | 'wrong' | 'solve') => {
      engineRef.current?.playKuroshioPuzzleSe(kind);
    },
    [],
  );
  const handleCompleteKuroshioVaultPuzzle = useCallback(() => {
    engineRef.current?.completeKuroshioVaultPuzzle();
  }, []);
  const handleOpenKuroshioNewspaper = useCallback(() => {
    engineRef.current?.openKuroshioNewspaper(false);
  }, []);
  const handleOpenKuroshioNewspaperFromDiscovery = useCallback(() => {
    engineRef.current?.openKuroshioNewspaper(true);
  }, []);
  const handleCloseKuroshioNewspaper = useCallback(() => {
    engineRef.current?.closeKuroshioNewspaper();
  }, []);
  const handleCloseKuroshioTvNews = useCallback(() => {
    engineRef.current?.closeKuroshioTvNews();
  }, []);
  const handleStepKuroshioTvNewsScene = useCallback((delta: -1 | 1) => {
    engineRef.current?.stepKuroshioTvNewsScene(delta);
  }, []);
  const handleSelectKuroshioTvNewsScene = useCallback((index: number) => {
    engineRef.current?.setKuroshioTvNewsScene(index);
  }, []);
  const handleCycleHomeTvChannelFromModal = useCallback(() => {
    engineRef.current?.cycleHomeTvChannelFromModal();
  }, []);
  const handleOpenKuroshioCaptainWill = useCallback(() => {
    engineRef.current?.openKuroshioCaptainWill();
  }, []);
  const handleToggleKuroshioGoldSkin = useCallback(() => {
    engineRef.current?.toggleKuroshioWatercraftGoldSkin();
  }, []);
  const handleCompassFastTravel = useCallback((area: MapAreaId) => {
    setFullMapOpen(false);
    engineRef.current?.compassFastTravelToArea(area);
  }, []);
  const handleOpenIslandWatercraftMenu = useCallback(() => {
    engineRef.current?.openIslandWatercraftMenu();
  }, []);
  const handleCloseIslandWatercraftMenu = useCallback(() => {
    engineRef.current?.closeIslandWatercraftMenu();
  }, []);
  const handleStartIslandWatercraftMode = useCallback(
    (mode: WatercraftModeId) => {
      engineRef.current?.startIslandWatercraftMode(mode);
    },
    [],
  );
  const handleReturnIslandWatercraftToPier = useCallback(() => {
    engineRef.current?.returnIslandWatercraftToPier();
  }, []);
  const handleOpenIslandFishingModal = useCallback(
    (tab: Exclude<FishingModalTab, 'none'>) => {
      engineRef.current?.openIslandFishingModal(tab);
    },
    [],
  );
  const handleCloseIslandFishingModal = useCallback(() => {
    engineRef.current?.closeIslandFishingModal();
  }, []);
  const handleStartIslandFishing = useCallback(() => {
    engineRef.current?.startIslandFishingAtNearbySpot();
  }, []);
  const handleExitIslandFishing = useCallback(() => {
    engineRef.current?.exitIslandFishing();
  }, []);
  const handleFishingAimChange = useCallback((dir: -1 | 0 | 1) => {
    engineRef.current?.setIslandFishingAimInput(dir);
  }, []);
  const handleFishingActionHeld = useCallback((held: boolean) => {
    engineRef.current?.setIslandFishingActionHeld(held);
  }, []);
  const handleFishingActionTap = useCallback(() => {
    engineRef.current?.triggerIslandFishingActionTap();
  }, []);
  const handleFishingRentRod = useCallback(() => {
    engineRef.current?.fishingRentRod();
  }, []);
  const handleFishingBuyRod = useCallback((rodId: FishingRodId) => {
    engineRef.current?.fishingBuyRod(rodId);
  }, []);
  const handleFishingEquipRod = useCallback((rodId: FishingRodId) => {
    engineRef.current?.fishingEquipRod(rodId);
  }, []);
  const handleFishingBuyBait = useCallback((baitId: FishingBaitId) => {
    engineRef.current?.fishingBuyBait(baitId);
  }, []);
  const handleFishingEquipBait = useCallback((baitId: FishingBaitId) => {
    engineRef.current?.fishingEquipBait(baitId);
  }, []);
  const handleFishingClaimFreeBait = useCallback(() => {
    engineRef.current?.fishingClaimFreeBait();
  }, []);
  const handleFishingKeepCatch = useCallback(() => {
    engineRef.current?.fishingKeepCatch();
  }, []);
  const handleFishingReleaseCatch = useCallback(() => {
    engineRef.current?.fishingReleaseCatch();
  }, []);
  const handleFishingCastAgain = useCallback(() => {
    engineRef.current?.fishingCastAgain();
  }, []);
  const handleFishingSellItem = useCallback((uid: string) => {
    engineRef.current?.fishingSellCoolerItem(uid);
  }, []);
  const handleFishingSellAll = useCallback(() => {
    engineRef.current?.fishingSellAllCooler();
  }, []);
  const handleFishingDonateAquarium = useCallback((uid: string) => {
    engineRef.current?.fishingDonateToAquarium(uid);
  }, []);
  const handleFishingCookFish = useCallback((uid: string) => {
    engineRef.current?.fishingCookCoolerFish(uid);
  }, []);
  const handleDebugWarp = useCallback((targetId: DebugWarpTargetId) => {
    setFullMapOpen(false);
    setActiveSubModal('none');
    engineRef.current?.debugWarpToTarget(targetId);
  }, []);
  const handleBuddyPet = useCallback(() => {
    engineRef.current?.triggerBuddyPet();
  }, []);
  const handleBuddyTalk = useCallback(() => {
    engineRef.current?.triggerBuddyTalk();
  }, []);
  const handleToggleBuddyEnabled = useCallback((enabled: boolean) => {
    engineRef.current?.setBuddyEnabled(enabled);
  }, []);
  const handleOpenVrLobby = useCallback(() => {
    engineRef.current?.openVrLobby();
  }, []);
  const handleCloseVrLobby = useCallback(() => {
    engineRef.current?.closeVrLobby();
  }, []);
  const handleStartVrStage = useCallback((stageId: VrStageId) => {
    engineRef.current?.startVrStage(stageId);
  }, []);
  const handleRequestVrAccessMode = useCallback((mode: VrAccessMode) => {
    engineRef.current?.setVrAccessMode(mode);
  }, []);
  const handleOpenVrGuardianModal = useCallback((targetMode: VrAccessMode) => {
    engineRef.current?.openVrGuardianModal(targetMode);
  }, []);
  const handleOpenVrGuardianFromPause = useCallback(() => {
    setActiveSubModal('none');
    engineRef.current?.resumeFromPause();
    engineRef.current?.openVrGuardianModal('action');
  }, []);
  const handleSubmitVrGuardianAnswer = useCallback(
    (answer: number): { passed: boolean; message: string } => {
      return (
        engineRef.current?.submitVrGuardianAnswer(answer) ?? {
          passed: false,
          message: 'VRシステムが じゅんびちゅう です。',
        }
      );
    },
    [],
  );
  const handleCancelVrGuardianModal = useCallback(() => {
    engineRef.current?.cancelVrGuardianModal();
  }, []);
  const handleActivateVrTerminal = useCallback(() => {
    engineRef.current?.activateVrTerminal();
  }, []);
  const handleToggleVrStagePause = useCallback(() => {
    engineRef.current?.toggleVrStagePause();
  }, []);
  const handleRestartVrStage = useCallback(() => {
    engineRef.current?.restartVrStage();
  }, []);
  const handleAbortVrStage = useCallback(() => {
    engineRef.current?.abortVrStage();
  }, []);
  const handleReturnVrToLobby = useCallback(() => {
    engineRef.current?.returnVrToLobby();
  }, []);
  const handleExitVrToCity = useCallback(() => {
    engineRef.current?.exitVrToCity();
  }, []);
  const handleDismissVrBanner = useCallback(() => {
    engineRef.current?.dismissVrBanner();
  }, []);
  const handleVrCombatMoveInput = useCallback((x: number, y: number) => {
    engineRef.current?.setVrCombatMoveInput(x, y);
  }, []);
  const handleVrCombatPulseFireChange = useCallback((held: boolean) => {
    engineRef.current?.setVrCombatPulseFireHeld(held);
  }, []);
  const handleVrCombatDodgePress = useCallback(() => {
    engineRef.current?.triggerVrCombatDodge();
  }, []);
  const handleVrCombatZeroNovaPress = useCallback(() => {
    engineRef.current?.triggerVrCombatZeroNova();
  }, []);
  const handleToggleVrCombatLowStimulus = useCallback(() => {
    engineRef.current?.toggleVrCombatLowStimulus();
  }, []);
  const handleOpenVrBriefing = useCallback(() => {
    engineRef.current?.openVrBriefing();
  }, []);
  const handleCloseVrBriefing = useCallback(() => {
    engineRef.current?.closeVrBriefing();
  }, []);
  const handleSetVrStartWithTutorial = useCallback((enabled: boolean) => {
    engineRef.current?.setVrStartWithTutorial(enabled);
  }, []);
  const handleSkipVrTutorial = useCallback(() => {
    engineRef.current?.skipVrTutorial();
  }, []);
  const handleStartVrMainBattleFromTutorial = useCallback(() => {
    engineRef.current?.startVrMainBattleFromTutorial();
  }, []);
  const handleSkipVrDiveComms = useCallback(() => {
    engineRef.current?.skipVrDiveComms();
  }, []);
  const handleSkipVrVsCard = useCallback(() => {
    engineRef.current?.skipVrVsCard();
  }, []);
  const handleSelectVrEvolution = useCallback((id: VrEvolutionId) => {
    engineRef.current?.selectVrCombatEvolution(id);
  }, []);
  const handleIssueVrSingleCard = useCallback((dropId: string) => {
    return engineRef.current?.issueVrSingleCard(dropId) ?? null;
  }, []);
  const handleIssueVrBulkNrCards = useCallback(() => {
    return engineRef.current?.issueVrBulkNrCards() ?? null;
  }, []);
  const handleBuyVrCardWithYen = useCallback((cardId: VrZCardId) => {
    return engineRef.current?.buyVrCardWithYen(cardId) ?? null;
  }, []);
  const handleSellVrCardForYen = useCallback((cardId: VrZCardId) => {
    return engineRef.current?.sellVrCardForYen(cardId) ?? null;
  }, []);
  const handleToggleEquipVrCard = useCallback((cardId: VrZCardId) => {
    return engineRef.current?.toggleEquipVrCard(cardId) ?? null;
  }, []);
  const handleEquipVrSuitItem = useCallback((itemId: VrSuitItemId) => {
    return engineRef.current?.equipVrSuitItem(itemId) ?? null;
  }, []);
  const handlePurchaseVrSuitItem = useCallback((itemId: VrSuitItemId) => {
    return engineRef.current?.purchaseVrSuitItem(itemId) ?? null;
  }, []);
  const handleCloseWorldLinkNpcModal = useCallback(() => {
    engineRef.current?.closeWorldLinkNpcModal();
  }, []);
  const handleClaimOffBlazeReward = useCallback(() => {
    return engineRef.current?.claimOffBlazeReward() ?? null;
  }, []);
  const handlePurchaseHiddenBrokerSuitItem = useCallback((itemId: VrSuitItemId) => {
    return engineRef.current?.purchaseHiddenBrokerSuitItem(itemId) ?? null;
  }, []);
  const handlePlayVrLobbySe = useCallback((event: VrCombatSePayload) => {
    engineRef.current?.playVrLobbySe(event);
  }, []);
  const handleOpenVrStoryTheater = useCallback((stageId: VrStageId) => {
    engineRef.current?.openVrStoryTheater(stageId);
  }, []);
  const handleCompleteVrStoryTheater = useCallback((skipped: boolean) => {
    engineRef.current?.completeVrStoryTheater(skipped);
  }, []);
  const handleCloseVrStoryTheater = useCallback(() => {
    engineRef.current?.closeVrStoryTheater();
  }, []);

  const arrestCinematic = status.arrestCinematic;
  const isCinematicActive = arrestCinematic.active;
  const canSkipArrestResult = arrestCinematic.canSkipResult;
  const homeModalOpen = status.homeGarage.activeModal !== 'none';
  const missionModalOpen = status.missionLoop.modalOpen;
  const dialogueOpen = status.npcDialogue.active;
  const atmModalOpen = status.bank.modalOpen;
  const konbiniShopModalOpen = status.konbiniShop.modalOpen;
  const trainTicketModalOpen = status.trainTransit.ticketModalOpen;
  const isTrainInTransit = status.trainTransit.isInTransit;
  const isTrainCabinView = status.trainTransit.isCabinViewActive;
  const cruiseTicketModalOpen = status.baysideCruise.ticketModalOpen;
  const isBaysideCruising = status.baysideCruise.isCruising;
  const islandBinocularsActive = status.islandPlay.binocularsActive;
  const islandBookOpen = status.islandPlay.bookOpen;
  const islandDiscoveryCardOpen = status.islandPlay.discoveryCard !== null;
  const kuroshioNotebookOpen = status.islandPlay.kuroshio.notebookOpen;
  const kuroshioPuzzleOpen = status.islandPlay.kuroshio.puzzleOpen;
  const kuroshioUnlockCinematicActive =
    status.islandPlay.kuroshio.unlockCinematicActive;
  const kuroshioNewspaperOpen = status.islandPlay.kuroshio.newspaperOpen;
  const kuroshioTvNewsOpen = status.islandPlay.kuroshio.tvNewsOpen;
  const worldLinkNpcModalOpen = status.activeWorldLinkNpcId !== null;
  const kuroshioEventModalOpen = status.islandPlay.kuroshio.eventModal !== null;
  const islandWatercraftMenuOpen = status.islandPlay.watercraft.menuOpen;
  const islandWatercraftResultOpen = status.islandPlay.watercraft.result !== null;
  const islandWatercraftSharkOver =
    status.islandPlay.watercraft.sharkAttackPhase !== 'none' ||
    status.islandPlay.watercraft.sharkGameOver !== null;
  const islandFishingActive = status.islandPlay.fishing.active;
  const islandFishingModalOpen = status.islandPlay.fishing.modalTab !== 'none';
  const zeroFrontier = status.zeroFrontier;
  const isVrActive =
    zeroFrontier.phase === 'stage' ||
    zeroFrontier.phase === 'result' ||
    zeroFrontier.phase === 'briefing';
  const vrModalOpen =
    zeroFrontier.lobbyModalOpen ||
    zeroFrontier.guardianModalOpen ||
    zeroFrontier.briefingModalOpen;
  const isTitleScreen = status.appScreenMode === 'title';
  const isPausedScreen = status.appScreenMode === 'paused';
  const isPlayingScreen = status.appScreenMode === 'playing';
  const showGameplayHud =
    isPlayingScreen && !isCinematicActive && !kuroshioUnlockCinematicActive;
  const showNormalHud =
    showGameplayHud &&
    !isTrainCabinView &&
    !isBaysideCruising &&
    !islandBinocularsActive &&
    !isVrActive;

  const canOpenFullMap =
    isPlayingScreen &&
    !isCinematicActive &&
    !isTrainInTransit &&
    !isTrainCabinView &&
    !isBaysideCruising &&
    !islandBinocularsActive &&
    !islandBookOpen &&
    !islandDiscoveryCardOpen &&
    !kuroshioNotebookOpen &&
    !kuroshioPuzzleOpen &&
    !kuroshioUnlockCinematicActive &&
    !kuroshioNewspaperOpen &&
    !kuroshioTvNewsOpen &&
    !worldLinkNpcModalOpen &&
    !kuroshioEventModalOpen &&
    !islandWatercraftMenuOpen &&
    !islandWatercraftResultOpen &&
    !islandWatercraftSharkOver &&
    !islandFishingActive &&
    !islandFishingModalOpen &&
    !homeModalOpen &&
    !missionModalOpen &&
    !dialogueOpen &&
    !atmModalOpen &&
    !konbiniShopModalOpen &&
    !trainTicketModalOpen &&
    !cruiseTicketModalOpen &&
    !isVrActive &&
    !vrModalOpen &&
    activeSubModal === 'none';

  const handleOpenFullMap = useCallback(() => {
    if (!canOpenFullMap) return;
    setFullMapOpen(true);
  }, [canOpenFullMap]);

  const handleCloseFullMap = useCallback(() => {
    setFullMapOpen(false);
  }, []);

  const handleSetDestinationPin = useCallback((pin: MapDestinationPin) => {
    setDestinationPin(pin);
    setPinArrivalToast(null);
  }, []);

  const handleClearDestinationPin = useCallback(() => {
    setDestinationPin(null);
  }, []);

  // PHASE 6-MAP1: 他モーダル・遷移・タイトル画面等になったら詳細マップを安全自動閉鎖
  useEffect(() => {
    if (!canOpenFullMap && fullMapOpen) {
      setFullMapOpen(false);
    }
  }, [canOpenFullMap, fullMapOpen]);

  // PHASE 6-MAP1: タイトル復帰時は目的地ピン・トーストもクリーンリセット
  useEffect(() => {
    if (isTitleScreen) {
      setFullMapOpen(false);
      setDestinationPin(null);
      setPinArrivalToast(null);
    }
  }, [isTitleScreen]);

  // PHASE 6-MAP1: 詳細マップ表示中は 3D シーン側の移動・車両操作・インタラクト入力を抑止
  useEffect(() => {
    engineRef.current?.setFullMapOpen(fullMapOpen);
  }, [fullMapOpen]);

  // PHASE 6-MAP1: 目的地ピン半径 10m 以内に到着したら自動解除＋お祝いトースト表示
  useEffect(() => {
    if (
      !destinationPin ||
      !isPlayingScreen ||
      isTrainInTransit ||
      isBaysideCruising ||
      isCinematicActive
    ) {
      return;
    }
    if (
      hasArrivedAtDestinationPin(
        destinationPin,
        status.trainTransit.activeArea,
        status.position.x,
        status.position.z,
      )
    ) {
      const arrivedLabel = destinationPin.label;
      setDestinationPin(null);
      setPinArrivalToast({ label: arrivedLabel, id: Date.now() });
    }
  }, [
    destinationPin,
    isPlayingScreen,
    isTrainInTransit,
    isBaysideCruising,
    isCinematicActive,
    status.trainTransit.activeArea,
    status.position.x,
    status.position.z,
  ]);

  useEffect(() => {
    if (!pinArrivalToast) return;
    const timer = window.setTimeout(() => {
      setPinArrivalToast(null);
    }, 3000);
    return () => {
      window.clearTimeout(timer);
    };
  }, [pinArrivalToast]);

  // 5-UI1 / 5-NPC3a / 5-ATM1 / 5-KONBINI2 / 6-TRAIN1a / 6-BAYSIDE2 / 6-MAP1 / 7-ZF1: プレイ中の Esc キーで各種モーダルを優先閉鎖、なければポーズメニューを開く
  useEffect(() => {
    if (
      !isPlayingScreen ||
      isCinematicActive ||
      isTrainInTransit ||
      kuroshioUnlockCinematicActive
    ) {
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== 'Escape' || e.repeat) return;
      e.preventDefault();
      if (zeroFrontier.guardianModalOpen) {
        engineRef.current?.cancelVrGuardianModal();
        return;
      }
      if (zeroFrontier.briefingModalOpen) {
        engineRef.current?.closeVrBriefing();
        return;
      }
      if (zeroFrontier.lobbyModalOpen) {
        engineRef.current?.closeVrLobby();
        return;
      }
      if (zeroFrontier.phase === 'stage') {
        engineRef.current?.toggleVrStagePause();
        return;
      }
      if (zeroFrontier.phase === 'result') {
        engineRef.current?.returnVrToLobby();
        return;
      }
      if (islandBinocularsActive) {
        engineRef.current?.exitIslandBinoculars();
        return;
      }
      if (islandFishingModalOpen) {
        engineRef.current?.closeIslandFishingModal();
        return;
      }
      if (islandFishingActive) {
        engineRef.current?.exitIslandFishing();
        return;
      }
      if (worldLinkNpcModalOpen) {
        engineRef.current?.closeWorldLinkNpcModal();
        return;
      }
      if (kuroshioTvNewsOpen) {
        engineRef.current?.closeKuroshioTvNews();
        return;
      }
      if (kuroshioNewspaperOpen) {
        engineRef.current?.closeKuroshioNewspaper();
        return;
      }
      if (kuroshioPuzzleOpen) {
        engineRef.current?.closeKuroshioVaultPuzzle();
        return;
      }
      if (kuroshioEventModalOpen) {
        engineRef.current?.dismissKuroshioEventModal(false);
        return;
      }
      if (kuroshioNotebookOpen) {
        engineRef.current?.closeKuroshioNotebook();
        return;
      }
      if (islandDiscoveryCardOpen) {
        engineRef.current?.dismissIslandTreasureCard();
        return;
      }
      if (islandBookOpen) {
        engineRef.current?.closeIslandTreasureBook();
        return;
      }
      if (fullMapOpen) {
        setFullMapOpen(false);
        return;
      }
      if (cruiseTicketModalOpen) {
        engineRef.current?.closeCruiseTicketModal();
        return;
      }
      if (trainTicketModalOpen) {
        engineRef.current?.closeTrainTicketModal();
        return;
      }
      if (konbiniShopModalOpen) {
        engineRef.current?.closeKonbiniShopModal();
        return;
      }
      if (atmModalOpen) {
        engineRef.current?.closeAtmModal();
        return;
      }
      if (dialogueOpen) {
        engineRef.current?.closeNpcDialogue();
        return;
      }
      if (homeModalOpen) {
        engineRef.current?.closeHomeGarageModal();
        return;
      }
      if (missionModalOpen) {
        engineRef.current?.closeMissionModal();
        return;
      }
      engineRef.current?.openPauseMenu();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [
    isPlayingScreen,
    isCinematicActive,
    isTrainInTransit,
    kuroshioUnlockCinematicActive,
    zeroFrontier.guardianModalOpen,
    zeroFrontier.briefingModalOpen,
    zeroFrontier.lobbyModalOpen,
    zeroFrontier.phase,
    islandBinocularsActive,
    islandFishingModalOpen,
    islandFishingActive,
    kuroshioTvNewsOpen,
    worldLinkNpcModalOpen,
    kuroshioNewspaperOpen,
    kuroshioPuzzleOpen,
    kuroshioEventModalOpen,
    kuroshioNotebookOpen,
    islandDiscoveryCardOpen,
    islandBookOpen,
    fullMapOpen,
    cruiseTicketModalOpen,
    trainTicketModalOpen,
    konbiniShopModalOpen,
    atmModalOpen,
    dialogueOpen,
    homeModalOpen,
    missionModalOpen,
  ]);

  // PHASE 6-MAP1: 外付けキーボード M キーで詳細全体マップを開閉トグル（入力フォーカス中・他モーダル中は発火抑止）
  useEffect(() => {
    if (!canOpenFullMap && !fullMapOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== 'KeyM' || e.repeat) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      e.preventDefault();
      setFullMapOpen((prev) => !prev);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [canOpenFullMap, fullMapOpen]);

  // 5-LOOP1: PC の J キーでミッションメニュー開閉（プレイ中のみ・連打リピート・入力中・連行演出中・各種モーダル・VR中は無視）
  useEffect(() => {
    if (
      !isPlayingScreen ||
      isVrActive ||
      vrModalOpen ||
      isCinematicActive ||
      isTrainInTransit ||
      fullMapOpen ||
      homeModalOpen ||
      dialogueOpen ||
      atmModalOpen ||
      konbiniShopModalOpen ||
      trainTicketModalOpen
    ) {
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== 'KeyJ' || e.repeat) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }
      e.preventDefault();
      engineRef.current?.toggleMissionModal();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [
    isPlayingScreen,
    isVrActive,
    vrModalOpen,
    isCinematicActive,
    isTrainInTransit,
    fullMapOpen,
    homeModalOpen,
    dialogueOpen,
    atmModalOpen,
    konbiniShopModalOpen,
    trainTicketModalOpen,
  ]);

  // PHASE 6-BUDDY1: 外付けキーボード対応（K キーで「なでる」、L キーで「はなす」）
  useEffect(() => {
    if (
      !isPlayingScreen ||
      isVrActive ||
      vrModalOpen ||
      !status.buddy.enabled ||
      status.controlMode !== 'foot' ||
      isCinematicActive ||
      isTrainInTransit ||
      isBaysideCruising ||
      islandBinocularsActive ||
      status.islandPlay.watercraft.riding ||
      islandFishingActive ||
      fullMapOpen ||
      homeModalOpen ||
      missionModalOpen ||
      dialogueOpen ||
      atmModalOpen ||
      konbiniShopModalOpen ||
      trainTicketModalOpen ||
      cruiseTicketModalOpen ||
      islandBookOpen ||
      islandDiscoveryCardOpen ||
      kuroshioNotebookOpen ||
      kuroshioPuzzleOpen ||
      kuroshioUnlockCinematicActive ||
      kuroshioNewspaperOpen ||
      kuroshioTvNewsOpen ||
      worldLinkNpcModalOpen ||
      kuroshioEventModalOpen ||
      islandWatercraftMenuOpen ||
      islandFishingModalOpen ||
      activeSubModal !== 'none'
    ) {
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (e.code !== 'KeyK' && e.code !== 'KeyL') return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }
      e.preventDefault();
      if (e.code === 'KeyK') {
        engineRef.current?.triggerBuddyPet();
      } else {
        engineRef.current?.triggerBuddyTalk();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [
    isPlayingScreen,
    isVrActive,
    vrModalOpen,
    status.buddy.enabled,
    status.controlMode,
    isCinematicActive,
    isTrainInTransit,
    isBaysideCruising,
    islandBinocularsActive,
    status.islandPlay.watercraft.riding,
    islandFishingActive,
    fullMapOpen,
    homeModalOpen,
    missionModalOpen,
    dialogueOpen,
    atmModalOpen,
    konbiniShopModalOpen,
    trainTicketModalOpen,
    cruiseTicketModalOpen,
    islandBookOpen,
    islandDiscoveryCardOpen,
    kuroshioNotebookOpen,
    kuroshioPuzzleOpen,
    kuroshioUnlockCinematicActive,
    kuroshioNewspaperOpen,
    kuroshioTvNewsOpen,
    worldLinkNpcModalOpen,
    kuroshioEventModalOpen,
    islandWatercraftMenuOpen,
    islandFishingModalOpen,
    activeSubModal,
  ]);

  // 5-C2: 罰金リザルト表示中は PC の Space / Enter でも即座に街復帰できる
  useEffect(() => {
    if (!canSkipArrestResult) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' || e.code === 'Enter') {
        e.preventDefault();
        engineRef.current?.continueArrestResult();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [canSkipArrestResult]);

  const timeLabel = TIME_OF_DAY_LABELS[status.timeOfDay];
  const weatherLabel = WEATHER_LABELS[status.weather];
  const ta = status.timeAttack;
  const coins = status.coins;
  const wallet = status.wallet;
  const police = status.police;
  const nowMs = performance.now();
  const coinJustCollected =
    coins.lastCollectTimeMs > 0 && nowMs - coins.lastCollectTimeMs < 320;
  const showWalletDelta =
    wallet.lastDeltaTimeMs > 0 &&
    wallet.lastDelta !== 0 &&
    nowMs - wallet.lastDeltaTimeMs < 2100;
  const isEjectFlashing =
    !isCinematicActive &&
    status.ejectDamageFlashTimeMs > 0 &&
    nowMs - status.ejectDamageFlashTimeMs < 950;
  const isVehicleBurning =
    status.controlMode === 'vehicle' &&
    !status.activeVehicleDamageImmune &&
    status.vehicleDamageState === 'burning';
  const hasTopVehicleBanner =
    isVehicleBurning || status.vehicleAlertMessage !== null;
  const searchSecondsCeil = Math.max(1, Math.ceil(police.searchRemainingSec));
  const searchProgressPct =
    police.searchDurationSec > 0
      ? Math.max(
          0,
          Math.min(100, (police.searchRemainingSec / police.searchDurationSec) * 100),
        )
      : 0;
  const arrestProgressPct = Math.max(
    0,
    Math.min(100, Math.round(police.arrestProgress01 * 100)),
  );
  const arrestResultCtx = arrestCinematic.context;
  const resultAutoSecCeil = Math.max(
    1,
    Math.ceil(arrestCinematic.resultAutoContinueSec),
  );

  const streetLife = status.streetLife;
  const konbiniShop = status.konbiniShop;
  const activeBoostRemainingSec = Math.max(
    streetLife.drinkBuffRemainingSec,
    konbiniShop.speedBoostRemainingSec,
  );
  const isEnergyBoostDominant =
    konbiniShop.speedBoostRemainingSec > streetLife.drinkBuffRemainingSec;
  const activeBoostDurationSec = isEnergyBoostDominant
    ? konbiniShop.speedBoostDurationSec
    : streetLife.drinkBuffDurationSec;
  const drinkBuffSecCeil = Math.ceil(activeBoostRemainingSec);
  const drinkBuffPct =
    activeBoostDurationSec > 0
      ? Math.max(
          0,
          Math.min(
            100,
            (activeBoostRemainingSec / activeBoostDurationSec) * 100,
          ),
        )
      : 0;
  const hasTopAlertBanner =
    hasTopVehicleBanner || status.policeAlertMessage !== null;

  return (
    <div className="viewport-root">
      <canvas ref={canvasRef} className="webgl-canvas" />
      {/* 5-B: 爆発時の自動緊急脱出ダメージ演出（非グロテスクなオレンジ琥珀ビネットフラッシュ） */}
      {isEjectFlashing && (
        <div
          key={status.ejectDamageFlashTimeMs}
          className="eject-impact-flash"
          aria-hidden="true"
        />
      )}
      {showGameplayHud &&
        !isTrainCabinView &&
        !islandBinocularsActive &&
        !vrModalOpen &&
        !isVrActive && (
        <TouchControls
          controlMode={status.controlMode}
          canEnterVehicle={status.canEnterVehicle}
          canExitVehicle={status.canExitVehicle}
          activeVehicleName={status.activeVehicleName}
          activeVehicleType={status.activeVehicleType}
          activeVehicleDamageImmune={status.activeVehicleDamageImmune}
          nearbyVehicleName={status.nearbyVehicleName}
          vehicleSpeedKmh={status.vehicleSpeedKmh}
          vehicleGear={status.vehicleGear}
          vehicleSpeedMode={status.vehicleSpeedMode}
          vehicleSpeedLimitKmh={status.vehicleSpeedLimitKmh}
          vehicleHp={status.vehicleHp}
          vehicleDamageState={status.vehicleDamageState}
          onMoveChange={handleMoveChange}
          onLookDelta={handleLookDelta}
          onSprintChange={handleSprintChange}
          onJump={handleJump}
          onInteract={handleInteract}
          onVehicleSteerChange={handleVehicleSteerChange}
          onVehicleThrottleChange={handleVehicleThrottleChange}
          onVehicleBrakeChange={handleVehicleBrakeChange}
          onCycleVehicleSpeedMode={handleCycleVehicleSpeedMode}
          onRingBicycleBell={handleRingBicycleBell}
          streetLife={streetLife}
          onStreetInteract={handleStreetInteract}
          playground={status.playground}
          onPlaygroundInteract={handlePlaygroundInteract}
          onPlaygroundActionChange={handlePlaygroundActionChange}
          homeGarage={status.homeGarage}
          onHomeGarageInteract={handleHomeGarageInteract}
          npcDialogue={status.npcDialogue}
          onNpcTalk={handleNpcTalk}
          bank={status.bank}
          onAtmInteract={handleAtmInteract}
          konbiniShop={konbiniShop}
          onKonbiniShelfInteract={handleKonbiniShelfInteract}
          onKonbiniShopInteract={handleKonbiniShopInteract}
          trainTransit={status.trainTransit}
          onTrainInteract={handleTrainInteract}
          baysideCruise={status.baysideCruise}
          onCruiseInteract={handleCruiseInteract}
          islandPlay={status.islandPlay}
          onInspectIslandTreasure={handleInspectIslandTreasure}
          onEnterIslandBinoculars={handleEnterIslandBinoculars}
          onOpenIslandWatercraftMenu={handleOpenIslandWatercraftMenu}
          onOpenIslandFishingModal={handleOpenIslandFishingModal}
          onStartIslandFishing={handleStartIslandFishing}
          onInteractKuroshio={handleInteractKuroshio}
          buddyEnabled={status.buddy.enabled}
          onBuddyPet={handleBuddyPet}
          onBuddyTalk={handleBuddyTalk}
          onHorn={handleHorn}
        />
      )}
      {showGameplayHud && !isVrActive && (
        <DebugHud
          status={status}
          onDebugWarp={handleDebugWarp}
          onToggleBuddyEnabled={handleToggleBuddyEnabled}
        />
      )}
      {/* PHASE 7-ZF1 / UPGRADE-ZF1: 竹芝 ZERO FRONTIER ARENA 受付近接ウェルカム（アリア挨拶＋E/Fボタン） */}
      {showNormalHud &&
        !vrModalOpen &&
        !dialogueOpen &&
        zeroFrontier.nearbyReception &&
        zeroFrontier.phase === 'city' &&
        (() => {
          const ariaWelcome = buildAriaReceptionDialogue(
            zeroFrontier.diverProfile.diverRank,
          );
          const isOfficialDiver = ariaWelcome.diverRank !== 'UNRANKED';
          return (
            <div
              style={{
                position: 'fixed',
                left: '50%',
                bottom: 102,
                transform: 'translateX(-50%)',
                zIndex: 42,
                pointerEvents: 'none',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 8,
                maxWidth: 'min(520px, 88vw)',
              }}
            >
              <div
                aria-live="polite"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 9,
                  padding: '8px 14px',
                  borderRadius: 14,
                  background: 'rgba(6, 22, 42, 0.9)',
                  border: isOfficialDiver
                    ? '1.5px solid rgba(253, 224, 71, 0.78)'
                    : '1.5px solid rgba(103, 232, 249, 0.78)',
                  boxShadow:
                    '0 8px 24px rgba(0, 12, 28, 0.56), 0 0 18px rgba(34, 211, 238, 0.25)',
                  backdropFilter: 'blur(8px)',
                  WebkitBackdropFilter: 'blur(8px)',
                  color: '#e0f2fe',
                }}
              >
                <span aria-hidden="true" style={{ fontSize: 18, flexShrink: 0 }}>
                  🤖
                </span>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 7,
                      flexWrap: 'wrap',
                    }}
                  >
                    <span
                      style={{
                        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                        fontSize: 10.5,
                        fontWeight: 900,
                        letterSpacing: '0.08em',
                        color: '#67e8f9',
                      }}
                    >
                      {ariaWelcome.ariaTag}
                    </span>
                    <span
                      style={{
                        fontSize: 10.5,
                        fontWeight: 900,
                        padding: '1px 7px',
                        borderRadius: 999,
                        background: isOfficialDiver
                          ? 'rgba(250, 204, 21, 0.25)'
                          : 'rgba(30, 41, 59, 0.75)',
                        border: isOfficialDiver
                          ? '1px solid rgba(253, 224, 71, 0.8)'
                          : '1px solid rgba(148, 163, 184, 0.55)',
                        color: isOfficialDiver ? '#fef08a' : '#cbd5e1',
                      }}
                    >
                      {ariaWelcome.rankBadgeJa}
                    </span>
                  </div>
                  <div
                    style={{
                      fontSize: 12.5,
                      fontWeight: 800,
                      lineHeight: 1.38,
                      color: '#f0f9ff',
                    }}
                  >
                    「{ariaWelcome.ariaProximityJa}」
                  </div>
                </div>
              </div>

              <div
                style={{ pointerEvents: 'auto' }}
                onPointerDown={(e) => e.stopPropagation()}
              >
                <button
                  type="button"
                  onClick={handleOpenVrLobby}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 10,
                    padding: '12px 24px',
                    borderRadius: 999,
                    border: '2px solid rgba(103, 232, 249, 0.92)',
                    background:
                      'linear-gradient(135deg, rgba(6, 78, 114, 0.94), rgba(8, 145, 178, 0.94))',
                    color: '#ecfeff',
                    fontSize: 16,
                    fontWeight: 800,
                    letterSpacing: '0.04em',
                    boxShadow:
                      '0 10px 28px rgba(8, 145, 178, 0.5), 0 0 18px rgba(34, 211, 238, 0.45)',
                    cursor: 'pointer',
                  }}
                >
                  <span aria-hidden="true">⚡</span>
                  <span>VRうけつけ（E/F）</span>
                </button>
              </div>
            </div>
          );
        })()}
      {/* PHASE 6-BUDDY1: 近未来AI相棒ドローン「カッチョ」吹き出しカプセル（上部中央安全レーン・pointer-events: none） */}
      {showGameplayHud &&
        !isTrainCabinView &&
        !islandBinocularsActive &&
        !homeModalOpen &&
        !missionModalOpen &&
        !dialogueOpen &&
        !atmModalOpen &&
        !konbiniShopModalOpen &&
        !trainTicketModalOpen &&
        !cruiseTicketModalOpen &&
        !islandBookOpen &&
        !islandDiscoveryCardOpen &&
        !kuroshioNotebookOpen &&
        !kuroshioPuzzleOpen &&
        !kuroshioNewspaperOpen &&
        !kuroshioTvNewsOpen &&
        !worldLinkNpcModalOpen &&
        !kuroshioEventModalOpen &&
        !islandWatercraftMenuOpen &&
        !islandFishingModalOpen &&
        !fullMapOpen &&
        !isVrActive &&
        activeSubModal === 'none' &&
        status.buddy.enabled &&
        status.buddy.speechText !== null && (
          <div
            key={status.buddy.speechSeq}
            className={`buddy-speech-bubble is-emotion-${status.buddy.speechEmotion}${
              islandFishingActive ? ' is-fishing-lane' : ''
            }`}
            role="status"
            aria-live="polite"
          >
            <span className="buddy-speech-avatar" aria-hidden="true">
              <svg viewBox="0 0 36 36" width="28" height="28">
                <circle cx="18" cy="19" r="12" fill="#f8fafc" stroke="#cbd5e1" strokeWidth="1.2" />
                <path d="M8 15 C10 6, 26 6, 28 15 Z" fill="#ff6b1a" />
                <line x1="12" y1="9" x2="10" y2="3" stroke="#f8fafc" strokeWidth="2.2" strokeLinecap="round" />
                <circle cx="10" cy="3" r="2.2" fill="#ff8c2e" />
                <line x1="24" y1="9" x2="26" y2="3" stroke="#f8fafc" strokeWidth="2.2" strokeLinecap="round" />
                <circle cx="26" cy="3" r="2.2" fill="#ff8c2e" />
                <rect x="9.5" y="14.5" width="17" height="9.5" rx="4.5" fill="#0b1322" />
                <circle
                  cx="14.5"
                  cy="19"
                  r="1.9"
                  fill={status.buddy.speechEmotion === 'alert' ? '#ff542e' : '#3ef4ff'}
                />
                <circle
                  cx="21.5"
                  cy="19"
                  r="1.9"
                  fill={status.buddy.speechEmotion === 'alert' ? '#ff542e' : '#3ef4ff'}
                />
                <path
                  d="M15.8 21.8 Q18 23.4 20.2 21.8"
                  fill="none"
                  stroke={status.buddy.speechEmotion === 'alert' ? '#ff542e' : '#3ef4ff'}
                  strokeWidth="1.3"
                  strokeLinecap="round"
                />
              </svg>
            </span>
            <span className="buddy-speech-body">
              <span className="buddy-speech-name">カッチョ</span>
              <span className="buddy-speech-text">{status.buddy.speechText}</span>
            </span>
          </div>
        )}
      {showNormalHud && (
        <>
      {/* PHASE 6-ISLAND1b / 6-ISLAND2b / 6-ISLAND3a: しおかぜじま専用 たからセンサー・図鑑・黒潮てちょう コンパクト HUD */}
      {status.trainTransit.activeArea === 'island' &&
        !status.islandPlay.watercraft.riding &&
        !islandFishingActive && (
        <div
          className="island-treasure-hud"
          aria-label="たからさがし HUD"
        >
          <button
            type="button"
            className={`island-sensor-btn is-band-${status.islandPlay.sensorBand}`}
            onClick={handleToggleIslandSensor}
            aria-pressed={status.islandPlay.sensorEnabled}
            aria-label={`たからセンサー ${status.islandPlay.sensorEnabled ? 'ON' : 'OFF'} ${status.islandPlay.sensorLabel}`}
          >
            <span className="island-sensor-led" aria-hidden="true" />
            <span className="island-sensor-text">
              <span className="island-sensor-title">
                📡 センサー {status.islandPlay.sensorEnabled ? 'ON' : 'OFF'}
              </span>
              <span className="island-sensor-state">
                {status.islandPlay.sensorLabel}
                {status.islandPlay.sensorDistanceMeters !== null &&
                status.islandPlay.sensorBand !== 'complete' &&
                status.islandPlay.sensorBand !== 'off'
                  ? `（約${status.islandPlay.sensorDistanceMeters}m）`
                  : ''}
              </span>
            </span>
          </button>
          <button
            type="button"
            className="island-book-btn"
            onClick={handleOpenIslandBook}
            aria-label={`たからずかん ${status.islandPlay.discoveredCount} / ${status.islandPlay.totalCount}`}
          >
            <span aria-hidden="true">📖</span>
            <span>
              ずかん {status.islandPlay.discoveredCount}/
              {status.islandPlay.totalCount}
            </span>
          </button>
          <button
            type="button"
            className="island-book-btn is-fish-dex"
            onClick={() => handleOpenIslandFishingModal('dex')}
            aria-label={`さかなずかん ${countDiscoveredSpecies(status.islandPlay.fishing.save, 'fish')} / ${FISH_SPECIES_COUNT}`}
          >
            <span aria-hidden="true">🐟</span>
            <span>
              さかなずかん{' '}
              {countDiscoveredSpecies(status.islandPlay.fishing.save, 'fish')}/
              {FISH_SPECIES_COUNT}
            </span>
          </button>
          <button
            type="button"
            className={`island-book-btn is-kuroshio-notebook${
              status.islandPlay.kuroshio.stage === 'completed'
                ? ' is-completed'
                : ''
            }`}
            onClick={handleOpenKuroshioNotebook}
            aria-label={`かいぞく てちょう ${status.islandPlay.kuroshio.foundFragments.length} / 4`}
          >
            <span aria-hidden="true">
              {status.islandPlay.kuroshio.stage === 'completed' ? '👑' : '📜'}
            </span>
            <span>
              かいぞく てちょう{' '}
              {status.islandPlay.kuroshio.stage === 'not_started'
                ? 'じょしょう'
                : status.islandPlay.kuroshio.stage === 'completed'
                  ? '4/4'
                  : `${status.islandPlay.kuroshio.foundFragments.length}/4`}
            </span>
          </button>
        </div>
      )}
      {/* PHASE 6-ISLAND3c: テレビ局風ニュース速報テロップ（号外終了後・約12秒間・操作非干渉） */}
      {showGameplayHud && status.islandPlay.kuroshio.newsTickerText && (
        <div
          className="kuroshio-news-ticker"
          role="status"
          aria-live="polite"
        >
          <span className="kuroshio-news-ticker-badge">速報</span>
          <div className="kuroshio-news-ticker-viewport">
            <span className="kuroshio-news-ticker-track">
              {status.islandPlay.kuroshio.newsTickerText}
            </span>
          </div>
        </div>
      )}
      {/* 6-ISLAND3a / 3c / FIX-ZF2: 黒潮号ミステリー 手がかり記録・進行・蒼海の羅針盤トースト（VR/ポーズ中は非表示・2.8s自動フェードアウト） */}
      {status.appScreenMode === 'playing' &&
        status.zeroFrontier.phase === 'city' &&
        !status.zeroFrontier.lobbyModalOpen &&
        !status.zeroFrontier.guardianModalOpen &&
        !status.zeroFrontier.briefingModalOpen &&
        !status.vrCombat.isPaused &&
        status.islandPlay.kuroshio.toastMessage && (
        <div
          className={`street-life-toast is-tone-info${
            status.islandPlay.kuroshio.toastMessage.includes('蒼海の羅針盤')
              ? ' is-kuroshio-compass-toast'
              : ''
          }${
            status.islandPlay.watercraft.riding
              ? ' is-watercraft-toast'
              : hasTopAlertBanner
                ? ' is-stacked'
                : ''
          }`}
          role="status"
          aria-live="polite"
        >
          <div className="street-life-toast-main">
            {status.islandPlay.kuroshio.toastMessage}
          </div>
        </div>
      )}
      {/* 6-TRAIN1a: 切符購入・乗車案内トースト */}
      {status.trainTransit.toastMessage && (
        <div
          className={`street-life-toast is-tone-${
            status.trainTransit.toastTone === 'warn'
              ? 'warn'
              : status.trainTransit.toastTone === 'success'
                ? 'drink'
                : 'info'
          }${hasTopAlertBanner ? ' is-stacked' : ''}`}
          role="status"
          aria-live="polite"
        >
          <div className="street-life-toast-main">
            {status.trainTransit.toastMessage}
          </div>
          {status.trainTransit.toastSubText && (
            <div className="street-life-toast-sub">
              {status.trainTransit.toastSubText}
            </div>
          )}
        </div>
      )}
      {/* 6-BAYSIDE2: 遊覧船チケット購入・乗船案内・帰港トースト */}
      {status.baysideCruise.toastMessage && (
        <div
          className={`street-life-toast is-tone-${
            status.baysideCruise.toastTone === 'warn'
              ? 'warn'
              : status.baysideCruise.toastTone === 'success'
                ? 'drink'
                : 'info'
          }${
            status.islandPlay.watercraft.riding
              ? ' is-watercraft-toast'
              : islandFishingActive
                ? ' is-fishing-toast'
                : hasTopAlertBanner || status.trainTransit.toastMessage !== null
                  ? ' is-stacked'
                  : ''
          }`}
          role="status"
          aria-live="polite"
        >
          <div className="street-life-toast-main">
            {status.baysideCruise.toastMessage}
          </div>
          {status.baysideCruise.toastSubText && (
            <div className="street-life-toast-sub">
              {status.baysideCruise.toastSubText}
            </div>
          )}
        </div>
      )}
      {/* 6-MAP1: 目的地ピン到着お祝いトースト */}
      {pinArrivalToast && (
        <div
          key={pinArrivalToast.id}
          className={`street-life-toast is-tone-bench${
            hasTopAlertBanner || status.trainTransit.toastMessage !== null
              ? ' is-stacked'
              : ''
          }`}
          role="status"
          aria-live="polite"
        >
          <div className="street-life-toast-main">📍 ついたよ！</div>
          <div className="street-life-toast-sub">
            {pinArrivalToast.label} に とうちゃく！
          </div>
        </div>
      )}
      {/* 5-UI1: プレイ画面の邪魔にならない控えめなポーズメニューボタン（PC: Esc キー対応） */}
      <button
        type="button"
        className="pause-menu-trigger-btn"
        onPointerDown={(e) => e.stopPropagation()}
        onClick={handleOpenPauseMenu}
        aria-label="ポーズメニューを開く"
        title="メニューを開く（Esc）"
      >
        <svg
          viewBox="0 0 24 24"
          width="14"
          height="14"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.3"
          strokeLinecap="round"
          aria-hidden="true"
        >
          <line x1="4" y1="7" x2="20" y2="7" />
          <line x1="4" y1="12" x2="20" y2="12" />
          <line x1="4" y1="17" x2="20" y2="17" />
        </svg>
        <span>MENU</span>
      </button>

      {/* 5-B: 車両発火カウントダウン緊急警告バナー / 爆発＆自動リスポーン通知トースト */}
      {isVehicleBurning ? (
        <div
          className="vehicle-fire-warning-banner"
          role="alert"
          aria-live="assertive"
        >
          <span className="vehicle-fire-warning-icon" aria-hidden="true">
            !
          </span>
          <span>
            車両発火！ 約 {Math.max(0.1, status.vehicleBurnRemainingSec).toFixed(1)} 秒後に爆発 — 今すぐ脱出！
          </span>
        </div>
      ) : (
        status.vehicleAlertMessage && (
          <div
            className={`vehicle-alert-toast is-tone-${status.vehicleAlertTone}`}
            role="status"
            aria-live="polite"
          >
            {status.vehicleAlertMessage}
          </div>
        )
      )}

      {/* 5-C1: 警察手配・逃走成功・確保＆罰金精算通知バナー */}
      {status.policeAlertMessage && (
        <div
          className={`police-alert-banner is-tone-${status.policeAlertTone}${
            hasTopVehicleBanner ? ' is-stacked' : ''
          }`}
          role="status"
          aria-live="assertive"
        >
          {status.policeAlertMessage}
        </div>
      )}

      {/* 5-KONBINI3a: 未精算持ち出し時の店員引き止め警告バナー（猶予秒数表示） */}
      {konbiniShop.unpaidAlertPhase === 'warning' && (
        <div
          className={`konbini-unpaid-warning-banner${
            hasTopAlertBanner ? ' is-stacked' : ''
          }`}
          role="alert"
          aria-live="assertive"
        >
          <div className="konbini-unpaid-warning-main">
            店員：「ちょっとお客様！お会計がまだですよ！お店に戻ってください！」
          </div>
          <div className="konbini-unpaid-warning-sub">
            ⚠️ あと{' '}
            <strong>
              {Math.max(1, Math.ceil(konbiniShop.unpaidGraceRemainingSec))}秒
            </strong>{' '}
            以内に店内へ戻る（カゴ {konbiniShop.basketTotalCount}点・
            {formatYen(konbiniShop.basketTotalYen)}）
          </div>
        </div>
      )}

      {/* 5-F2: 犬なで・自販機購入・ベンチ休憩・景観スポット発見トースト通知 */}
      {streetLife.toastMessage && (
        <div
          className={`street-life-toast is-tone-${streetLife.toastTone}${
            hasTopAlertBanner ? ' is-stacked' : ''
          }`}
          role="status"
          aria-live="polite"
        >
          <div className="street-life-toast-main">{streetLife.toastMessage}</div>
          {streetLife.toastSubText && (
            <div className="street-life-toast-sub">{streetLife.toastSubText}</div>
          )}
        </div>
      )}

      {/* 5-HOME1: 自宅セーブ・マイガレージ保管・大型車ガード通知トースト */}
      {status.homeGarage.toastMessage && (
        <div
          className={`home-garage-toast is-tone-${status.homeGarage.toastTone}${
            hasTopAlertBanner || streetLife.toastMessage !== null ? ' is-stacked' : ''
          }`}
          role="status"
          aria-live="polite"
        >
          <div className="street-life-toast-main">{status.homeGarage.toastMessage}</div>
          {status.homeGarage.toastSubText && (
            <div className="street-life-toast-sub">{status.homeGarage.toastSubText}</div>
          )}
        </div>
      )}

      {/* 5-KONBINI2: コンビニ飲食使用時の軽量トースト（モーダルを閉じた直後も読める） */}
      {!konbiniShopModalOpen && konbiniShop.toastMessage && (
        <div
          className={`street-life-toast is-tone-drink${
            hasTopAlertBanner ||
            streetLife.toastMessage !== null ||
            status.homeGarage.toastMessage !== null
              ? ' is-stacked'
              : ''
          }`}
          role="status"
          aria-live="polite"
        >
          <div className="street-life-toast-main">{konbiniShop.toastMessage}</div>
          {konbiniShop.toastSubText && (
            <div className="street-life-toast-sub">{konbiniShop.toastSubText}</div>
          )}
        </div>
      )}

      {/* 5-LOOP1: ミッション進行バナー（ミッション中のみ画面上部中央へコンパクト表示） */}
      {status.missionLoop.activeMissionKind !== 'none' && (
        <div
          className={`mission-progress-banner is-kind-${status.missionLoop.activeMissionKind}${
            hasTopAlertBanner ? ' is-stacked' : ''
          }`}
          role="status"
          aria-live="polite"
        >
          <div className="mission-banner-row">
            <span className="mission-banner-badge">
              {status.missionLoop.activeMissionKind === 'delivery' ? '📦 配達' : '🚌 バス'}
            </span>
            <span className="mission-banner-title">
              {status.missionLoop.activeMissionTitle}
            </span>
            <span className="mission-banner-step">
              {status.missionLoop.awaitingBusBoard
                ? '乗車待ち'
                : `${Math.min(status.missionLoop.currentStepIndex + 1, Math.max(1, status.missionLoop.totalSteps))}/${status.missionLoop.totalSteps}`}
            </span>
            <span
              className={`mission-banner-timer${
                status.missionLoop.remainingSec <= 20 ? ' is-urgent' : ''
              }`}
            >
              ⏱ {Math.max(0, Math.ceil(status.missionLoop.remainingSec))}s
            </span>
            <button
              type="button"
              className="mission-banner-abort-btn"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={handleAbortActiveMission}
              title="進行中のミッションを中断"
            >
              中断
            </button>
          </div>
          <div className="mission-banner-sub">
            <span className="mission-banner-dest">
              {status.missionLoop.awaitingBusBoard ? '🚌 目標：' : '📍 次：'}
              <strong>{status.missionLoop.nextDestinationLabel}</strong>
            </span>
            <span className="mission-banner-dist">
              あと {Math.max(0, Math.round(status.missionLoop.distanceToTargetMeters))}m
            </span>
          </div>
          {status.missionLoop.activeMissionKind === 'bus' &&
            !status.missionLoop.awaitingBusBoard &&
            status.missionLoop.inBusStopZone && (
              <div className="mission-bus-gauge-wrap">
                <span className="mission-bus-gauge-label">
                  {status.missionLoop.busStopProgress01 > 0.02
                    ? '乗降中…停車維持'
                    : 'バス停内：減速して停車'}
                </span>
                <div className="mission-bus-gauge-track">
                  <div
                    className="mission-bus-gauge-fill"
                    style={{
                      width: `${Math.max(0, Math.min(100, Math.round(status.missionLoop.busStopProgress01 * 100)))}%`,
                    }}
                  />
                </div>
              </div>
            )}
        </div>
      )}

      {/* 5-LOOP1: ミッション報酬・ランクアップ・アンロック・マイカー召喚トースト */}
      {status.missionLoop.toastMessage && (
        <div
          className={`mission-toast is-tone-${status.missionLoop.toastTone}${
            hasTopAlertBanner ||
            streetLife.toastMessage !== null ||
            status.homeGarage.toastMessage !== null ||
            status.missionLoop.activeMissionKind !== 'none'
              ? ' is-stacked'
              : ''
          }`}
          role="status"
          aria-live="polite"
        >
          <div className="street-life-toast-main">{status.missionLoop.toastMessage}</div>
          {status.missionLoop.toastSubText && (
            <div className="street-life-toast-sub">{status.missionLoop.toastSubText}</div>
          )}
        </div>
      )}

      {/* 5-F2 / 6-ISLAND1b: ベンチ・ビーチチェア休憩＆眺めモード中の下部ヒントバナー */}
      {streetLife.isSittingOnBench && (
        <div className="bench-rest-banner" role="status" aria-live="polite">
          {status.trainTransit.activeArea === 'island'
            ? `🏖️ ${streetLife.activeBenchLabel ?? 'ビーチチェア'} で ひとやすみ中 — うみながめモード（うごく か ボタン で たつ）`
            : `🪑 ${streetLife.activeBenchLabel ?? 'ベンチ'}で休憩中 — 街眺めモード（移動またはボタンで立つ）`}
        </div>
      )}

      {/* HOME-05: 自宅ソファ・書斎チェア着座中の下部ヒントバナー */}
      {status.homeGarage.isSittingOnHomeSeat && !status.homeGarage.isShowerActive && (
        <div className="bench-rest-banner" role="status" aria-live="polite">
          🛋️ {status.homeGarage.activeHomeSeatLabel ?? '自宅'}でくつろぎ中（移動・ジャンプ・立ち上がるボタンで起立）
        </div>
      )}

      {/* 5-F3c-2: さくら中央公園 遊具プレイ中の下部ヒントバナー */}
      {status.playground.isPlaying && status.playground.bannerText && (
        <div className="playground-play-banner" role="status" aria-live="polite">
          {status.playground.bannerText}
        </div>
      )}

      {/* 4-B / 5-F2 / FIX-ISLAND2a-POLISH / 6-ISLAND2b: 画面上部中央の通常探索 HUD（水上バイク搭乗・釣り中は一時非表示） */}
      {!status.islandPlay.watercraft.riding && !islandFishingActive && (
      <div className="gameplay-top-hud">
        <div
          className={`coin-hud-pill${coinJustCollected ? ' is-pop' : ''}`}
          aria-label={`累計獲得コイン ${coins.totalCollected} 枚`}
        >
          <span className="coin-hud-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="16" height="16">
              <circle cx="12" cy="12" r="10" fill="#facc15" stroke="#ca8a04" strokeWidth="2" />
              <circle cx="12" cy="12" r="6.5" fill="none" stroke="#fef08a" strokeWidth="1.5" />
            </svg>
          </span>
          <span className="coin-hud-total">{coins.totalCollected}</span>
          <span className="coin-hud-field">
            {coins.fieldCollectedCount}/{coins.totalFieldCoins}
          </span>
          {coins.fieldCollectedCount > 0 && (
            <button
              type="button"
              className="coin-reset-btn"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={handleRespawnCoins}
              title="取得済みコインを再配置"
              aria-label="取得済みコインを再配置"
            >
              再配置
            </button>
          )}
        </div>

        <div
          className="scenic-hud-pill"
          aria-label={`景観スポット発見 ${streetLife.discoveredSpotCount} / ${streetLife.totalSpotCount}`}
          title="徒歩でランドマークを訪れると初回発見ボーナス +¥300"
        >
          <span aria-hidden="true">📍</span>
          <span>
            {streetLife.discoveredSpotCount}/{streetLife.totalSpotCount}
          </span>
        </div>

        {/* 6-TRAIN1b / 6-BAYSIDE2 / 6-ISLAND1a: エリア＆きっぷ・ゆうらんせん・しま航路チケット所持 HUD */}
        {(status.trainTransit.activeArea === 'takeshiba' ||
          status.trainTransit.activeArea === 'island' ||
          status.trainTransit.toTakeshibaTickets > 0 ||
          status.trainTransit.toCityTickets > 0 ||
          status.baysideCruise.tickets > 0 ||
          status.baysideCruise.islandReturnTickets > 0) && (
          <div className="train-area-badge" role="status" aria-live="polite">
            {status.trainTransit.activeArea === 'takeshiba' && (
              <span className="train-area-label">🌊 たけしば エリア</span>
            )}
            {status.trainTransit.activeArea === 'island' && (
              <span className="train-area-label">🏝️ しおかぜじま</span>
            )}
            {status.trainTransit.toTakeshibaTickets > 0 && (
              <span className="train-area-ticket-pill">
                🎫 たけしば いき
                {status.trainTransit.toTakeshibaTickets > 1
                  ? ` ×${status.trainTransit.toTakeshibaTickets}`
                  : ''}
              </span>
            )}
            {status.trainTransit.toCityTickets > 0 && (
              <span className="train-area-ticket-pill is-return">
                🎫 もとのまち いき
                {status.trainTransit.toCityTickets > 1
                  ? ` ×${status.trainTransit.toCityTickets}`
                  : ''}
              </span>
            )}
            {status.baysideCruise.wildlifeTickets > 0 && (
              <span className="train-area-ticket-pill is-cruise">
                🐬 イルカ・クジラ券
                {status.baysideCruise.wildlifeTickets > 1
                  ? ` ×${status.baysideCruise.wildlifeTickets}`
                  : ''}
              </span>
            )}
            {status.baysideCruise.nightTickets > 0 && (
              <span className="train-area-ticket-pill is-cruise is-night-cruise">
                🎆 やけい＆はなび券
                {status.baysideCruise.nightTickets > 1
                  ? ` ×${status.baysideCruise.nightTickets}`
                  : ''}
              </span>
            )}
            {status.baysideCruise.islandFerryTickets > 0 && (
              <span className="train-area-ticket-pill is-cruise">
                🏝️ しおかぜじま券
                {status.baysideCruise.islandFerryTickets > 1
                  ? ` ×${status.baysideCruise.islandFerryTickets}`
                  : ''}
              </span>
            )}
            {status.baysideCruise.islandReturnTickets > 0 && (
              <span className="train-area-ticket-pill is-return">
                🚢 たけしば帰り券
                {status.baysideCruise.islandReturnTickets > 1
                  ? ` ×${status.baysideCruise.islandReturnTickets}`
                  : ''}
              </span>
            )}
          </div>
        )}

        {activeBoostRemainingSec > 0 && (
          <div
            className="drink-buff-pill"
            aria-label={`${isEnergyBoostDominant ? 'エナジーブースト' : 'ドリンクバフ'} 残り ${drinkBuffSecCeil} 秒`}
          >
            <span aria-hidden="true">{isEnergyBoostDominant ? '⚡' : '🥤'}</span>
            <span>
              {isEnergyBoostDominant ? 'ENERGY UP' : 'DASH UP'} {drinkBuffSecCeil}s
            </span>
            <div
              className="drink-buff-fill"
              style={{ width: `${drinkBuffPct.toFixed(1)}%` }}
              aria-hidden="true"
            />
          </div>
        )}

        {status.homeGarage.refreshBuffRemainingSec > 0 && (
          <div
            className="home-refresh-pill"
            aria-label={`リフレッシュ状態 残り ${Math.ceil(status.homeGarage.refreshBuffRemainingSec)} 秒`}
          >
            <span aria-hidden="true">✨</span>
            <span>
              リフレッシュ {Math.ceil(status.homeGarage.refreshBuffRemainingSec)}s
            </span>
            <div
              className="home-refresh-fill"
              style={{
                width: `${Math.max(
                  0,
                  Math.min(
                    100,
                    (status.homeGarage.refreshBuffRemainingSec /
                      Math.max(1, status.homeGarage.refreshBuffDurationSec)) *
                      100,
                  ),
                ).toFixed(1)}%`,
              }}
              aria-hidden="true"
            />
          </div>
        )}

        {status.islandPlay.fishing.foodBuff &&
          status.islandPlay.fishing.foodBuff.remainingSec > 0 && (
            <div
              className="island-food-buff-pill"
              aria-label={`${status.islandPlay.fishing.foodBuff.label} のこり ${Math.ceil(status.islandPlay.fishing.foodBuff.remainingSec)} びょう`}
            >
              <span aria-hidden="true">🔥</span>
              <span>
                {status.islandPlay.fishing.foodBuff.kind === 'fishing_luck'
                  ? 'たいりょうパワー'
                  : status.islandPlay.fishing.foodBuff.kind === 'sea_power'
                    ? 'うみのちから'
                    : 'すいすいパワー'}{' '}
                {Math.ceil(status.islandPlay.fishing.foodBuff.remainingSec)}s
              </span>
            </div>
          )}

        {/* 5-KONBINI3a: 未精算商品が1点以上ある間だけ表示するコンパクトな買い物カゴミニHUD */}
        {konbiniShop.basketTotalCount > 0 && (
          <div
            className={`konbini-basket-hud-pill${
              wallet.balance < konbiniShop.basketTotalYen ? ' is-shortfall' : ''
            }`}
            role="status"
            aria-label={`買い物カゴ ${konbiniShop.basketTotalCount}点 合計 ${formatYen(konbiniShop.basketTotalYen)} 残金 ${formatYen(wallet.balance)}`}
          >
            <span>
              🧺 カゴ: {konbiniShop.basketTotalCount}点（合計{' '}
              {formatYen(konbiniShop.basketTotalYen)}）｜残金{' '}
              {formatYen(wallet.balance)}
            </span>
          </div>
        )}

        {status.controlMode === 'vehicle' && (
          <button
            type="button"
            className="vehicle-recover-btn"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={handleRecoverVehicle}
            aria-label="車体復帰（スタック脱出）"
            title="最も近い車道へ瞬時に復帰（スタック脱出）"
          >
            <svg
              viewBox="0 0 24 24"
              width="16"
              height="16"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.3"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
              <path d="M3 3v5h5" />
            </svg>
            <span>復帰</span>
          </button>
        )}

        {ta.mode === 'running' ? (
          <div className="time-attack-hud-pill" aria-live="polite">
            <span className="ta-hud-badge">TA</span>
            <span className="ta-hud-timer">{formatTimeAttackMs(ta.elapsedMs)}</span>
            <span className="ta-hud-gates">
              残り {ta.remainingGates}/{ta.totalGates}
            </span>
            <button
              type="button"
              className="ta-hud-btn"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={handleRetryTimeAttack}
              title="スタート地点から再挑戦"
            >
              再挑戦
            </button>
            <button
              type="button"
              className="ta-hud-btn is-abort"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={handleAbortTimeAttack}
              title="タイムアタックを中断"
            >
              中断
            </button>
          </div>
        ) : (
          ta.bestTimeMs !== null && (
            <div className="time-attack-best-pill" title="タイムアタック自己ベスト記録">
              <span className="ta-best-label">BEST</span>
              <span className="ta-best-value">{formatTimeAttackMs(ta.bestTimeMs)}</span>
            </div>
          )
        )}
      </div>
      )}

      {/* 4-B: タイムアタック ゴール／自己ベスト更新お祝いバナー */}
      {ta.mode === 'finished' && ta.lastClearTimeMs !== null && (
        <div
          className={`time-attack-result-card${ta.isNewRecord ? ' is-new-record' : ''}`}
          role="status"
          aria-live="assertive"
        >
          {ta.isNewRecord && (
            <div className="ta-result-record-badge">★ NEW RECORD! 自己ベスト更新 ★</div>
          )}
          <div className="ta-result-title">TIME ATTACK CLEAR!</div>
          <div className="ta-result-time">{formatTimeAttackMs(ta.lastClearTimeMs)}</div>
          {ta.bestTimeMs !== null && (
            <div className="ta-result-best">
              自己ベスト: {formatTimeAttackMs(ta.bestTimeMs)}
            </div>
          )}
          <div className="ta-result-actions">
            <button
              type="button"
              className="ta-result-btn is-primary"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={handleRetryTimeAttack}
            >
              STARTから再挑戦
            </button>
            <button
              type="button"
              className="ta-result-btn"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={handleDismissTimeAttackResult}
            >
              閉じる
            </button>
          </div>
        </div>
      )}

      <button
        type="button"
        className={`time-of-day-btn is-time-${status.timeOfDay}`}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={handleCycleTimeOfDay}
        aria-label={`時間帯を切替（現在: ${timeLabel.ja}）`}
        title={`Time: ${timeLabel.ja} (${timeLabel.en})`}
      >
        {status.timeOfDay === 'morning' && (
          <svg
            viewBox="0 0 24 24"
            width="18"
            height="18"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M17 18a5 5 0 0 0-10 0" />
            <line x1="12" y1="2" x2="12" y2="9" />
            <polyline points="9 5 12 2 15 5" />
            <line x1="4.22" y1="10.22" x2="5.64" y2="11.64" />
            <line x1="1" y1="18" x2="23" y2="18" />
            <line x1="18.36" y1="11.64" x2="19.78" y2="10.22" />
          </svg>
        )}
        {status.timeOfDay === 'day' && (
          <svg
            viewBox="0 0 24 24"
            width="18"
            height="18"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <circle cx="12" cy="12" r="4" />
            <line x1="12" y1="2" x2="12" y2="5" />
            <line x1="12" y1="19" x2="12" y2="22" />
            <line x1="4.93" y1="4.93" x2="7.05" y2="7.05" />
            <line x1="16.95" y1="16.95" x2="19.07" y2="19.07" />
            <line x1="2" y1="12" x2="5" y2="12" />
            <line x1="19" y1="12" x2="22" y2="12" />
            <line x1="4.93" y1="19.07" x2="7.05" y2="16.95" />
            <line x1="16.95" y1="7.05" x2="19.07" y2="4.93" />
          </svg>
        )}
        {status.timeOfDay === 'sunset' && (
          <svg
            viewBox="0 0 24 24"
            width="18"
            height="18"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M17 18a5 5 0 0 0-10 0" />
            <line x1="12" y1="9" x2="12" y2="4" />
            <line x1="4.22" y1="10.22" x2="5.64" y2="11.64" />
            <line x1="1" y1="18" x2="23" y2="18" />
            <line x1="18.36" y1="11.64" x2="19.78" y2="10.22" />
            <line x1="5" y1="22" x2="19" y2="22" />
          </svg>
        )}
        {status.timeOfDay === 'night' && (
          <svg
            viewBox="0 0 24 24"
            width="18"
            height="18"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
          </svg>
        )}
        <span className="time-of-day-label">{timeLabel.ja}</span>
      </button>
      <button
        type="button"
        className={`weather-btn is-weather-${status.weather}`}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={handleCycleWeather}
        aria-label={`天候を切替（現在: ${weatherLabel.ja}）`}
        title={`Weather: ${weatherLabel.ja} (${weatherLabel.en})`}
      >
        {status.weather === 'sunny' && (
          <svg
            viewBox="0 0 24 24"
            width="18"
            height="18"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <circle cx="12" cy="12" r="4.5" />
            <line x1="12" y1="2" x2="12" y2="4.5" />
            <line x1="12" y1="19.5" x2="12" y2="22" />
            <line x1="4.93" y1="4.93" x2="6.7" y2="6.7" />
            <line x1="17.3" y1="17.3" x2="19.07" y2="19.07" />
            <line x1="2" y1="12" x2="4.5" y2="12" />
            <line x1="19.5" y1="12" x2="22" y2="12" />
            <line x1="4.93" y1="19.07" x2="6.7" y2="17.3" />
            <line x1="17.3" y1="6.7" x2="19.07" y2="4.93" />
          </svg>
        )}
        {status.weather === 'cloudy' && (
          <svg
            viewBox="0 0 24 24"
            width="18"
            height="18"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M18 10h-1.26A8 8 0 1 0 9 20h9a5 5 0 0 0 0-10z" />
          </svg>
        )}
        {status.weather === 'drizzle' && (
          <svg
            viewBox="0 0 24 24"
            width="18"
            height="18"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M18 10h-1.26A7.5 7.5 0 1 0 9 16h9a4.5 4.5 0 0 0 0-9z" />
            <line x1="9.5" y1="19" x2="9" y2="20.8" />
            <line x1="14.5" y1="19" x2="14" y2="20.8" />
          </svg>
        )}
        {status.weather === 'rain' && (
          <svg
            viewBox="0 0 24 24"
            width="18"
            height="18"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M18 10h-1.26A7.5 7.5 0 1 0 9 16h9a4.5 4.5 0 0 0 0-9z" />
            <line x1="8" y1="19" x2="7" y2="22" />
            <line x1="12" y1="19" x2="11" y2="22" />
            <line x1="16" y1="19" x2="15" y2="22" />
          </svg>
        )}
        {status.weather === 'fog' && (
          <svg
            viewBox="0 0 24 24"
            width="18"
            height="18"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M17.5 11h-1.1A6.5 6.5 0 1 0 9.5 14h8a3.5 3.5 0 0 0 0-7z" />
            <line x1="4" y1="17.5" x2="20" y2="17.5" />
            <line x1="6" y1="21" x2="18" y2="21" />
          </svg>
        )}
        <span className="weather-label">{weatherLabel.ja}</span>
      </button>
      <button
        type="button"
        className={`audio-mute-btn${status.audioMuted ? ' is-muted' : ''}`}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={handleToggleAudioMute}
        aria-label={status.audioMuted ? '音声をオンにする' : '音声をミュートにする'}
        aria-pressed={status.audioMuted}
        title={status.audioMuted ? 'Sound OFF' : 'Sound ON'}
      >
        {status.audioMuted ? (
          <svg
            viewBox="0 0 24 24"
            width="20"
            height="20"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
            <line x1="22" y1="9" x2="16" y2="15" />
            <line x1="16" y1="9" x2="22" y2="15" />
          </svg>
        ) : (
          <svg
            viewBox="0 0 24 24"
            width="20"
            height="20"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
            <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
            <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
          </svg>
        )}
      </button>
      {!islandFishingActive && (
        <button
          type="button"
          className="home-shortcut-btn"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={handleTeleportToHome}
          aria-label="自宅へ戻る"
          title="自宅＆マイガレージへ移動"
        >
          <span aria-hidden="true">🏠</span>
          <span>自宅</span>
        </button>
      )}
      {/* 5-LOOP1: ミッション＆アンロックメニュー（PC: J キー） */}
      {!isCinematicActive && !islandFishingActive && (
        <button
          type="button"
          className={`mission-menu-btn${
            status.missionLoop.activeMissionKind !== 'none' ? ' is-running' : ''
          }`}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={handleOpenMissionModal}
          aria-label="ミッション・アンロックメニューを開く"
          title="ミッション＆アンロック（J）"
        >
          <span aria-hidden="true">📋</span>
          <span>ミッション</span>
          {status.missionLoop.activeMissionKind !== 'none' && (
            <span className="mission-menu-dot" aria-hidden="true" />
          )}
        </button>
      )}
      <Minimap
        getSnapshot={handleGetMinimapSnapshot}
        destinationPin={destinationPin}
        onOpenFullMap={canOpenFullMap ? handleOpenFullMap : undefined}
      />

      {/* 5-C1 / 6-MAP1: 画面右上（ミニマップ直下・pointer-events:none で右側スワイプ操作を一切阻害しない）所持金・手配レベル・目的地ナビチップ */}
      <div className="wallet-wanted-stack" aria-label="所持金および警察手配状況">
        {destinationPin && (
          <div className="map-pin-nav-chip" role="status" aria-live="polite">
            <button
              type="button"
              className="map-pin-nav-chip-main"
              onPointerDown={(e) => e.stopPropagation()}
              onTouchStart={(e) => e.stopPropagation()}
              onClick={handleOpenFullMap}
              aria-label={`もくてきち ${destinationPin.label} を ぜんたいマップで みる`}
            >
              <span className="map-pin-nav-icon" aria-hidden="true">
                📍
              </span>
              <span className="map-pin-nav-text">
                {destinationPin.area === status.trainTransit.activeArea
                  ? `${destinationPin.label} まで ${formatDistanceMeters(
                      computeDistanceMeters(
                        status.position.x,
                        status.position.z,
                        destinationPin.x,
                        destinationPin.z,
                      ),
                    )}`
                  : `${destinationPin.label}（🚃 でんしゃ で いこう）`}
              </span>
            </button>
            <button
              type="button"
              className="map-pin-nav-clear"
              onPointerDown={(e) => e.stopPropagation()}
              onTouchStart={(e) => e.stopPropagation()}
              onClick={handleClearDestinationPin}
              aria-label="もくてきち ピンを けす"
              title="ピンを けす"
            >
              ✕
            </button>
          </div>
        )}
        <div
          className={`wallet-hud-pill${
            showWalletDelta
              ? wallet.lastDelta > 0
                ? ' is-gain'
                : ' is-loss'
              : ''
          }`}
          aria-label={`所持金 ${formatYen(wallet.balance)}`}
        >
          <span className="wallet-hud-badge" aria-hidden="true">
            ¥
          </span>
          <span className="wallet-hud-amount">
            {wallet.balance.toLocaleString('en-US')}
          </span>
          {showWalletDelta && (
            <span
              className={`wallet-hud-delta ${
                wallet.lastDelta > 0 ? 'is-gain' : 'is-loss'
              }`}
            >
              {wallet.lastDelta > 0
                ? `+${formatYen(wallet.lastDelta)}`
                : `-${formatYen(Math.abs(wallet.lastDelta))}`}
            </span>
          )}
        </div>

        <div
          className={`wanted-hud-panel is-level-${police.wantedLevel} is-phase-${police.phase}`}
          aria-live="polite"
        >
          <div className="wanted-hud-top-row">
            <div
              className="wanted-stars"
              aria-label={`手配レベル ${police.wantedLevel} ${police.wantedLabel}`}
            >
              {[1, 2, 3].map((star) => (
                <span
                  key={star}
                  className={`wanted-star${
                    police.wantedLevel >= star ? ' is-lit' : ''
                  }`}
                >
                  ★
                </span>
              ))}
            </div>
            <span className="wanted-tier-label">{police.wantedLabel}</span>
          </div>

          {police.wantedLevel > 0 && (
            <div className="wanted-status-area">
              {police.phase === 'arresting' ? (
                <>
                  <div className="wanted-status-line is-arresting">
                    ⚠️ 確保進行中 {police.arrestRemainingSec.toFixed(1)}秒
                  </div>
                  <div className="wanted-progress-track">
                    <div
                      className="wanted-progress-fill is-arrest"
                      style={{ width: `${arrestProgressPct}%` }}
                    />
                  </div>
                </>
              ) : police.phase === 'searching' ? (
                <>
                  <div className="wanted-status-line is-searching">
                    🔍 捜索中：残り {searchSecondsCeil}秒
                  </div>
                  <div className="wanted-progress-track">
                    <div
                      className="wanted-progress-fill is-search"
                      style={{ width: `${searchProgressPct}%` }}
                    />
                  </div>
                </>
              ) : (
                <div className="wanted-status-line is-chasing">
                  🚨 追跡中
                  {police.activeCruiserCount >= 2
                    ? `（パトカー${police.activeCruiserCount}台）`
                    : ''}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
        </>
      )}

      {/* 5-C2: 逮捕・パトカー連行シネマティック専用レイヤー（上下レターボックス黒帯・暗転フェード・罰金リザルト） */}
      {isCinematicActive && (
        <>
          <div
            className="cinematic-letterbox cinematic-letterbox-top"
            style={{
              transform: `translateY(${((arrestCinematic.letterbox01 - 1) * 100).toFixed(2)}%)`,
            }}
            aria-hidden="true"
          />
          <div
            className="cinematic-letterbox cinematic-letterbox-bottom"
            style={{
              transform: `translateY(${((1 - arrestCinematic.letterbox01) * 100).toFixed(2)}%)`,
            }}
            aria-hidden="true"
          />
          {arrestCinematic.fadeBlack01 > 0.004 && (
            <div
              className="arrest-fade-overlay"
              style={{ opacity: arrestCinematic.fadeBlack01 }}
              aria-hidden="true"
            />
          )}
          {arrestCinematic.showResult && arrestResultCtx && (
            <div
              className="arrest-result-overlay"
              role="dialog"
              aria-modal="true"
              aria-label="確保・罰金リザルト"
              onClick={handleContinueArrestResult}
            >
              <div
                className="arrest-result-card"
                onClick={(e) => {
                  e.stopPropagation();
                  handleContinueArrestResult();
                }}
              >
                <div className="arrest-result-siren-bar" aria-hidden="true" />
                <div className="arrest-result-kicker">POLICE CUSTODY REPORT</div>
                <h2 className="arrest-result-title">🚔 確保・連行されました</h2>

                <div className="arrest-result-rows">
                  <div className="arrest-result-row">
                    <span className="arrest-result-label">手配レベル</span>
                    <span className="arrest-result-value is-wanted">
                      <span className="arrest-result-stars" aria-hidden="true">
                        {'★'.repeat(arrestResultCtx.wantedLevel)}
                        {'☆'.repeat(Math.max(0, 3 - arrestResultCtx.wantedLevel))}
                      </span>
                      <span>
                        ★{arrestResultCtx.wantedLevel}（
                        {WANTED_LEVEL_LABELS[arrestResultCtx.wantedLevel]}）
                      </span>
                    </span>
                  </div>

                  <div className="arrest-result-row">
                    <span className="arrest-result-label">罰金</span>
                    <span className="arrest-result-value is-fine">
                      -{formatYen(arrestResultCtx.paidAmount)}
                    </span>
                  </div>

                  {arrestResultCtx.wasShortfall && (
                    <div className="arrest-result-note">
                      規定罰金 {formatYen(arrestResultCtx.fineAmount)}（残高不足のため
                      {formatYen(arrestResultCtx.paidAmount)} を精算）
                    </div>
                  )}

                  <div className="arrest-result-row is-balance">
                    <span className="arrest-result-label">残り所持金</span>
                    <span className="arrest-result-value">
                      {formatYen(arrestResultCtx.remainingBalance)}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  className="arrest-result-continue-btn"
                  disabled={!canSkipArrestResult}
                  onClick={(e) => {
                    e.stopPropagation();
                    handleContinueArrestResult();
                  }}
                >
                  街へ復帰する
                </button>
                <div className="arrest-result-hint">
                  {canSkipArrestResult
                    ? `画面タップ／クリックで続行（あと ${resultAutoSecCeil} 秒で自動復帰）`
                    : `まもなく復帰できます…（あと ${resultAutoSecCeil} 秒）`}
                </div>
              </div>
            </div>
          )}
        </>
      )}
      {/* 5-HOME1 / 5-LOOP1 / HOME-12: ベッド休憩・セーブ＆マイガレージ管理＆クローゼット着替えモーダル */}
      {showGameplayHud && (
        <HomeGarageModal
          homeGarage={status.homeGarage}
          currentTimeOfDay={status.timeOfDay}
          walletBalance={status.wallet.balance}
          unlockedItemIds={status.missionLoop.unlockedItemIds}
          selectedPaintId={status.missionLoop.selectedPaintId}
          onClose={handleCloseHomeGarageModal}
          onRestToTime={handleRestAtHomeBed}
          onSaveNow={handleSaveGameAtHome}
          onChangeSpawnPref={handleChangeHomeSpawnPref}
          onResetSave={handleResetHomeSave}
          onStoreVehicleInSlot={handleStoreGarageVehicleInSlot}
          onActivateGarageSlot={handleActivateGarageSlot}
          onClearGarageSlot={handleClearGarageSlot}
          onSelectPaint={handleSelectOrBuyPaint}
          onPreviewPaint={handlePreviewPaint}
          onSelectOutfit={handleSelectOutfit}
          onPreviewOutfit={handlePreviewOutfit}
        />
      )}
      {/* 5-LOOP1: 統合ミッション受注・アンロック＆特典・戦績＆シティランクモーダル */}
      {showGameplayHud && (
        <MissionLoopModal
          mission={status.missionLoop}
          timeAttack={status.timeAttack}
          walletBalance={status.wallet.balance}
          garageStoredCount={status.homeGarage.storedCount}
          activeGarageCarName={
            (status.homeGarage.activeSlotIndex !== null
              ? status.homeGarage.slots[status.homeGarage.activeSlotIndex]?.displayName
              : status.homeGarage.slots.find((s) => s.occupied)?.displayName) ?? null
          }
          onClose={handleCloseMissionModal}
          onStartDelivery={handleStartDelivery}
          onStartBus={handleStartBus}
          onStartTimeAttack={handleStartTimeAttackFromMission}
          onAbortMission={handleAbortActiveMission}
          onSelectOrBuyPaint={handleSelectOrBuyPaint}
          onSelectOrBuyHorn={handleSelectOrBuyHorn}
          onPreviewHorn={handlePreviewHorn}
          onBuyCarDeliveryPerk={handleBuyCarDeliveryPerk}
          onCallMyCar={handleCallMyCar}
        />
      )}
      {/* 5-NPC3a: 一般市民NPC状況連動会話ウィンドウ */}
      {showGameplayHud && (
        <DialogueModal
          dialogue={status.npcDialogue}
          onAdvance={handleAdvanceNpcDialogue}
          onSelectChoice={handleSelectNpcDialogueChoice}
          onClose={handleCloseNpcDialogue}
        />
      )}
      {/* 5-ATM1: 北通りコンビニ店内 銀行ATM操作モーダル */}
      {showGameplayHud && (
        <AtmModal
          bank={status.bank}
          walletBalance={status.wallet.balance}
          onDeposit={handleDepositToBank}
          onWithdraw={handleWithdrawFromBank}
          onClose={handleCloseAtmModal}
        />
      )}
      {/* 5-KONBINI2 / 5-KONBINI3a / 5-KONBINI3b: 北通りコンビニ 棚選択・レジ精算（けいさんモード対応）＆もちもの操作モーダル */}
      {showGameplayHud && (
        <KonbiniShopModal
          shop={konbiniShop}
          walletBalance={status.wallet.balance}
          paymentPracticeMode={status.settings.paymentPracticeMode}
          onTogglePaymentPracticeMode={handleTogglePaymentPracticeMode}
          onAddToBasket={handleAddKonbiniBasketItem}
          onRemoveFromBasket={handleRemoveKonbiniBasketItem}
          onCheckout={handleCheckoutKonbiniBasket}
          onCheckoutWithPractice={handleCheckoutKonbiniWithPractice}
          onPlayPracticeSe={handlePlayPaymentPracticeSe}
          onUse={handleUseKonbiniItem}
          onClose={handleCloseKonbiniShopModal}
        />
      )}
      {/* 6-TRAIN1a: 駅の自動券売機モーダル（けいさんモード再利用＆通常ワンタップ購入対応） */}
      {showGameplayHud && (
        <TrainTicketModal
          transit={status.trainTransit}
          walletBalance={status.wallet.balance}
          paymentPracticeMode={status.settings.paymentPracticeMode}
          onTogglePaymentPracticeMode={handleTogglePaymentPracticeMode}
          onPurchaseDirect={handlePurchaseTrainTicketDirect}
          onPurchaseWithPractice={handlePurchaseTrainTicketWithPractice}
          onIssueFreeReturnPass={handleIssueFreeReturnPass}
          onPlayPracticeSe={handlePlayPaymentPracticeSe}
          onClose={handleCloseTrainTicketModal}
        />
      )}
      {/* 6-BAYSIDE2 / 6-BAYSIDE-OCEAN1: 竹芝ふなつきば 遊覧船 2コース選択＆乗船券売所モーダル */}
      {showGameplayHud && (
        <CruiseTicketModal
          cruise={status.baysideCruise}
          walletBalance={status.wallet.balance}
          paymentPracticeMode={status.settings.paymentPracticeMode}
          heroVipFerryPass={status.islandPlay.kuroshio.compassUnlocked}
          onTogglePaymentPracticeMode={handleTogglePaymentPracticeMode}
          onSelectCourse={handleSelectCruiseCourse}
          onPurchaseDirect={handlePurchaseCruiseTicketDirect}
          onPurchaseWithPractice={handlePurchaseCruiseTicketWithPractice}
          onIssueFreeIslandReturnTicket={handleIssueFreeIslandReturnTicket}
          onPlayPracticeSe={handlePlayPaymentPracticeSe}
          onClose={handleCloseCruiseTicketModal}
        />
      )}
      {/* 6-BAYSIDE-OCEAN1: クルーズ終了後の発見ご褒美＆記念リザルトバナー */}
      {showGameplayHud && !isBaysideCruising && status.baysideCruise.resultBanner && (
        <div
          className="bayside-cruise-result-banner"
          role="status"
          aria-live="polite"
          onPointerDown={(e) => e.stopPropagation()}
          onTouchStart={(e) => e.stopPropagation()}
        >
          <div className="bayside-cruise-result-header">
            <div className="bayside-cruise-result-title">
              {status.baysideCruise.resultBanner.title}
            </div>
            <div className="bayside-cruise-result-sub">
              {status.baysideCruise.resultBanner.subtitle}
            </div>
          </div>
          <ul className="bayside-cruise-result-list">
            {status.baysideCruise.resultBanner.highlights.map((line, idx) => (
              <li key={idx}>{line}</li>
            ))}
          </ul>
          <div className="bayside-cruise-result-footer">
            <span className="bayside-cruise-result-records">
              きろく：🐬 {status.baysideCruise.resultBanner.totalDolphinDiscoveries}かい ／ 🐳{' '}
              {status.baysideCruise.resultBanner.totalWhaleDiscoveries}かい ／ 🎆{' '}
              {status.baysideCruise.resultBanner.totalNightPhotos}かい
            </span>
            <button
              type="button"
              className="bayside-cruise-result-close-btn"
              onClick={handleDismissCruiseResultBanner}
            >
              👌 とじる
            </button>
          </div>
        </div>
      )}
      {/* 6-BAYSIDE2 / 6-BAYSIDE-OCEAN1 / 6-ISLAND1a: 遊覧船＆しま往復航路 HUD */}
      {showGameplayHud && isBaysideCruising && (
        <div
          className="bayside-cruise-hud"
          role="region"
          aria-label={
            status.baysideCruise.activeVoyageDirection !== 'none'
              ? 'しおかぜじま こうろ'
              : 'とうきょうわん ゆうらんせん クルーズ'
          }
        >
          {status.baysideCruise.photoFlashAlpha > 0.01 && (
            <div
              className="bayside-cruise-shutter-flash"
              aria-hidden="true"
              style={{
                opacity: Math.max(
                  0,
                  Math.min(0.88, status.baysideCruise.photoFlashAlpha * 0.85),
                ),
              }}
            />
          )}

          <div className="bayside-cruise-top-bar">
            {status.baysideCruise.announcementVisible ? (
              <div
                className="bayside-cruise-banner"
                role="status"
                aria-live="polite"
              >
                <div className="bayside-cruise-banner-sub">
                  {status.baysideCruise.announcementSub}
                </div>
                <div className="bayside-cruise-banner-main">
                  {status.baysideCruise.announcementMain}
                </div>
                {status.baysideCruise.activeVoyageDirection === 'none' && (
                  <div className="bayside-cruise-discovery-row">
                    {status.baysideCruise.activeCourseId === 'night_fireworks' ? (
                      <span
                        className={`bayside-cruise-disc-chip${
                          status.baysideCruise.tookFireworksPhotoThisCruise
                            ? ' is-found'
                            : ''
                        }`}
                      >
                        🎆 きねんしゃしん：
                        {status.baysideCruise.tookFireworksPhotoThisCruise
                          ? 'さつえいずみ！'
                          : 'はなびで しゃしん！'}
                      </span>
                    ) : (
                      <>
                        <span
                          className={`bayside-cruise-disc-chip${
                            status.baysideCruise.foundDolphinsThisCruise
                              ? ' is-found'
                              : ''
                          }`}
                        >
                          🐬 イルカ：
                          {status.baysideCruise.foundDolphinsThisCruise
                            ? 'はっけん！'
                            : 'さがそう'}
                        </span>
                        <span
                          className={`bayside-cruise-disc-chip${
                            status.baysideCruise.foundWhaleThisCruise
                              ? ' is-found'
                              : ''
                          }`}
                        >
                          🐳 クジラ：
                          {status.baysideCruise.foundWhaleThisCruise
                            ? 'はっけん！'
                            : 'さがそう'}
                        </span>
                      </>
                    )}
                  </div>
                )}
                <div className="bayside-cruise-progress-track" aria-hidden="true">
                  <div
                    className="bayside-cruise-progress-fill"
                    style={{
                      width: `${Math.max(
                        0,
                        Math.min(100, status.baysideCruise.progress01 * 100),
                      ).toFixed(1)}%`,
                    }}
                  />
                </div>
              </div>
            ) : (
              <div className="bayside-cruise-mini-progress" aria-hidden="true">
                <span>
                  {status.baysideCruise.activeVoyageDirection === 'to_island'
                    ? '🏝️ しおかぜじま ゆき'
                    : status.baysideCruise.activeVoyageDirection === 'to_takeshiba'
                      ? '🚢 たけしば ゆき'
                      : status.baysideCruise.activeCourseId === 'night_fireworks'
                        ? '🎆 やけい＆はなび クルーズ'
                        : '🐬 イルカ・クジラ ウォッチングびん'}
                  （のこり 約{status.baysideCruise.remainingSec}びょう）
                </span>
                <div className="bayside-cruise-progress-track">
                  <div
                    className="bayside-cruise-progress-fill"
                    style={{
                      width: `${Math.max(
                        0,
                        Math.min(100, status.baysideCruise.progress01 * 100),
                      ).toFixed(1)}%`,
                    }}
                  />
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            className="bayside-cruise-return-btn"
            onPointerDown={(e) => e.stopPropagation()}
            onTouchStart={(e) => e.stopPropagation()}
            onClick={
              status.baysideCruise.activeVoyageDirection !== 'none'
                ? handleSkipSeaVoyage
                : handleReturnCruiseToPort
            }
            aria-label={
              status.baysideCruise.activeVoyageDirection !== 'none'
                ? 'こうかいを スキップ'
                : 'みなとに もどる'
            }
          >
            {status.baysideCruise.activeVoyageDirection !== 'none'
              ? 'スキップ ▶'
              : '⚓ みなとに もどる'}
          </button>

          <div className="bayside-cruise-bottom-bar">
            {status.baysideCruise.photoAvailable && (
              <button
                type="button"
                className="bayside-cruise-photo-btn"
                onPointerDown={(e) => e.stopPropagation()}
                onTouchStart={(e) => e.stopPropagation()}
                onClick={handleCaptureCruisePhoto}
                aria-label="しゃしんをとる"
              >
                <span className="bayside-cruise-photo-main">
                  {status.baysideCruise.photoButtonLabel}
                </span>
                <span className="bayside-cruise-photo-sub">
                  タップ または Space / E キーで ボーナスゲット！
                </span>
              </button>
            )}
            <button
              type="button"
              className="bayside-cruise-cam-btn"
              onPointerDown={(e) => e.stopPropagation()}
              onTouchStart={(e) => e.stopPropagation()}
              onClick={handleToggleCruiseCameraMode}
              aria-label="カメラの し点を きりかえる"
            >
              <span className="bayside-cruise-cam-main">
                {status.baysideCruise.cameraMode === 'deck'
                  ? '🎥 ② ふね全体ビュー に きりかえ'
                  : '👁️ ① デッキ目線 に きりかえ'}
              </span>
              <span className="bayside-cruise-cam-sub">
                {status.baysideCruise.cameraMode === 'deck'
                  ? 'いま：① デッキ目線（ドラッグで まわりを みわたせるよ）'
                  : 'いま：② ふね全体ビュー（ドラッグで ぐるっと みられるよ）'}
              </span>
            </button>
          </div>
        </div>
      )}
      {/* 6-TRAIN1b: 乗車中の明るい通勤電車内ビュー専用 HUD（上部ひらがな行き先案内＋右上スキップ） */}
      {showGameplayHud && isTrainCabinView && (
        <div
          className="train-cabin-hud"
          role="region"
          aria-label="でんしゃ じょうしゃちゅう"
        >
          <div className="train-cabin-banner" role="status" aria-live="polite">
            <div className="train-cabin-banner-sub">
              {status.trainTransit.cabinAnnouncementSub}
            </div>
            <div className="train-cabin-banner-main">
              🚃 {status.trainTransit.cabinAnnouncementMain}
            </div>
            <div className="train-cabin-progress-track" aria-hidden="true">
              <div
                className="train-cabin-progress-fill"
                style={{
                  width: `${Math.max(
                    0,
                    Math.min(100, status.trainTransit.cabinProgress01 * 100),
                  ).toFixed(1)}%`,
                }}
              />
            </div>
          </div>
          {status.trainTransit.canSkipCabin && (
            <button
              type="button"
              className="train-cabin-skip-btn"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={handleSkipTrainCabin}
              aria-label="しゃないビューを スキップ"
            >
              スキップ ▶
            </button>
          )}
        </div>
      )}
      {/* 6-TRAIN1b: 車内ビュー開始時の軽い暗転フェードベール */}
      {showGameplayHud &&
        isTrainCabinView &&
        status.trainTransit.transitFadeOpacity > 0.005 && (
          <div
            className="train-cabin-fade-veil"
            style={{ opacity: status.trainTransit.transitFadeOpacity }}
            aria-hidden="true"
          />
        )}
      {/* 6-TRAIN1b: 電車発車〜竹芝／中央駅到着トランジション軽量フェード＆アナウンス */}
      {showGameplayHud &&
        !isTrainCabinView &&
        status.trainTransit.transitFadeOpacity > 0.005 && (
          <div
            className="train-transit-overlay"
            style={{ opacity: status.trainTransit.transitFadeOpacity }}
            role="status"
            aria-live="assertive"
          >
            <div className="train-transit-card">
              <div className="train-transit-kicker">TAKESHIBA LINE TRANSIT</div>
              <div className="train-transit-headline">
                {status.trainTransit.transitHeadline}
              </div>
              <div className="train-transit-subline">
                {status.trainTransit.transitSubline}
              </div>
            </div>
          </div>
        )}
      {/* HOME-07B: 2F シャワー入浴演出中の軽量ミスト＆進捗バー */}
      {showGameplayHud && status.homeGarage.isShowerActive && (
        <div className="home-shower-overlay" role="status" aria-live="polite">
          <div className="home-shower-card">
            <div className="home-shower-title">🚿 シャワー入浴中…</div>
            <div className="home-shower-bar-track">
              <div
                className="home-shower-bar-fill"
                style={{
                  width: `${Math.max(
                    0,
                    Math.min(100, status.homeGarage.showerProgress01 * 100),
                  ).toFixed(1)}%`,
                }}
              />
            </div>
          </div>
        </div>
      )}
      {/* 5-HOME1: ベッド休憩時の軽量CSS暗転フェード */}
      {showGameplayHud && status.homeGarage.restFadeOpacity > 0.005 && (
        <div
          className="home-rest-fade-overlay"
          style={{ opacity: status.homeGarage.restFadeOpacity }}
          aria-hidden="true"
        />
      )}
      {/* 5-UI1: ライブ都市背景＋シネマティックタイトル画面 */}
      {isTitleScreen && (
        <TitleScreen
          saveSummary={status.titleSaveSummary}
          hasActiveSession={status.hasActiveSession}
          subModalOpen={activeSubModal !== 'none'}
          onContinue={handleStartContinue}
          onNewGame={handleStartNewGame}
          onOpenSettings={handleOpenSettings}
          onOpenGuide={handleOpenGuide}
        />
      )}
      {/* 5-UI1: ポーズメニューモーダル */}
      <PauseMenuModal
        open={isPausedScreen}
        subModalOpen={activeSubModal !== 'none'}
        buddy={status.buddy}
        onToggleBuddyEnabled={handleToggleBuddyEnabled}
        vrAccessMode={zeroFrontier.accessMode}
        onOpenVrGuardianSettings={handleOpenVrGuardianFromPause}
        onResume={handleResumeFromPause}
        onOpenSettings={handleOpenSettings}
        onOpenGuide={handleOpenGuide}
        onReturnToTitle={handleReturnToTitle}
      />
      {/* 5-UI1: タイトル／ポーズ共通 設定モーダル */}
      <SettingsModal
        open={activeSubModal === 'settings'}
        settings={status.settings}
        currentDpr={status.dpr}
        onUpdateSettings={handleUpdateSettings}
        onClose={handleCloseSubModal}
      />
      {/* 5-UI1: タイトル／ポーズ共通 操作ガイドモーダル */}
      <HowToPlayModal
        open={activeSubModal === 'guide'}
        onClose={handleCloseSubModal}
      />
      {/* 6-MAP1: 視認性を邪魔しない 2D Canvas 詳細全体マップモーダル（閉じている間は描画ゼロ） */}
      {showGameplayHud && (
        <FullAreaMapModal
          open={fullMapOpen}
          currentArea={status.trainTransit.activeArea}
          destinationPin={destinationPin}
          compassUnlocked={status.islandPlay.kuroshio.compassUnlocked}
          onCompassFastTravel={handleCompassFastTravel}
          getSnapshot={handleGetMinimapSnapshot}
          onSetDestinationPin={handleSetDestinationPin}
          onClearDestinationPin={handleClearDestinationPin}
          onClose={handleCloseFullMap}
        />
      )}
      {/* PHASE 6-ISLAND1b: 宝物発見＆コンプリートお祝いカード */}
      {showNormalHud && status.islandPlay.discoveryCard && (
        <div
          className="island-discovery-card-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="たからを みつけたよ"
          onPointerDown={(e) => {
            if (e.target === e.currentTarget) {
              handleDismissIslandCard();
            }
          }}
        >
          <div
            className={`island-discovery-card${
              status.islandPlay.discoveryCard.isGrandPrize ? ' is-grand' : ''
            }${
              status.islandPlay.discoveryCard.justCompletedAll
                ? ' is-complete'
                : ''
            }`}
          >
            <div className="island-discovery-badge">
              {status.islandPlay.discoveryCard.justCompletedAll
                ? '👑 ぜんぶ コンプリート！'
                : '✨ たからを みつけたよ！'}
            </div>
            <div className="island-discovery-icon" aria-hidden="true">
              {status.islandPlay.discoveryCard.icon}
            </div>
            <div className="island-discovery-spot">
              {status.islandPlay.discoveryCard.spotLabel}
            </div>
            <h2 className="island-discovery-name">
              {status.islandPlay.discoveryCard.name}
            </h2>
            <p className="island-discovery-desc">
              {status.islandPlay.discoveryCard.description}
            </p>
            <div className="island-discovery-rewards">
              <span className="island-discovery-reward-pill">
                🪙 +¥
                {status.islandPlay.discoveryCard.rewardYen.toLocaleString(
                  'en-US',
                )}
              </span>
              {status.islandPlay.discoveryCard.completionBonusYen > 0 && (
                <span className="island-discovery-reward-pill is-bonus">
                  🎉 コンプリート +¥
                  {status.islandPlay.discoveryCard.completionBonusYen.toLocaleString(
                    'en-US',
                  )}
                </span>
              )}
            </div>
            <button
              type="button"
              className="island-discovery-close-btn"
              onClick={handleDismissIslandCard}
            >
              やったね！（とじる）
            </button>
          </div>
        </div>
      )}
      {/* PHASE 6-ISLAND1b: しおかぜじま「たからずかん」モーダル */}
      {showNormalHud && (
        <IslandTreasureBookModal
          open={status.islandPlay.bookOpen}
          discoveredIds={status.islandPlay.discoveredIds}
          completionBonusClaimed={status.islandPlay.completionBonusClaimed}
          onClose={handleCloseIslandBook}
        />
      )}
      {/* PHASE 6-ISLAND3a / 3c: 大型歴史ミステリー『くろしお の ぼうけん てちょう』＆最終パズル＆号外＆演出モーダル */}
      {showNormalHud && (
        <KuroshioNotebookModal
          open={status.islandPlay.kuroshio.notebookOpen}
          stage={status.islandPlay.kuroshio.stage}
          discoveredClueIds={status.islandPlay.kuroshio.discoveredClueIds}
          foundFragments={status.islandPlay.kuroshio.foundFragments}
          completedAtIso={status.islandPlay.kuroshio.completedAtIso}
          compassUnlocked={status.islandPlay.kuroshio.compassUnlocked}
          onOpenNewspaper={handleOpenKuroshioNewspaper}
          onOpenCaptainWill={handleOpenKuroshioCaptainWill}
          onClose={handleCloseKuroshioNotebook}
        />
      )}
      {showNormalHud && (
        <KuroshioVaultPuzzleModal
          open={status.islandPlay.kuroshio.puzzleOpen}
          onPlaySe={handlePlayKuroshioPuzzleSe}
          onSolved={handleCompleteKuroshioVaultPuzzle}
          onClose={handleCloseKuroshioVaultPuzzle}
        />
      )}
      {showNormalHud && (
        <KuroshioEventModal
          event={status.islandPlay.kuroshio.eventModal}
          onDismiss={handleDismissKuroshioEventModal}
          onOpenNewspaper={
            status.islandPlay.kuroshio.eventModal?.kind === 'home_display'
              ? handleOpenKuroshioNewspaper
              : handleOpenKuroshioNewspaperFromDiscovery
          }
        />
      )}
      {showNormalHud && (
        <KuroshioNewspaperModal
          open={status.islandPlay.kuroshio.newspaperOpen}
          animateSpin={status.islandPlay.kuroshio.newspaperAnimateSpin}
          completedAtIso={status.islandPlay.kuroshio.completedAtIso}
          onClose={handleCloseKuroshioNewspaper}
        />
      )}
      {showNormalHud && (
        <KuroshioTvNewsModal
          open={status.islandPlay.kuroshio.tvNewsOpen}
          stage={status.islandPlay.kuroshio.stage}
          sceneIndex={status.islandPlay.kuroshio.tvNewsSceneIndex}
          zeroFrontier={zeroFrontier}
          onStepScene={handleStepKuroshioTvNewsScene}
          onSelectScene={handleSelectKuroshioTvNewsScene}
          onOpenNewspaper={handleOpenKuroshioNewspaper}
          onCycleAmbientChannel={handleCycleHomeTvChannelFromModal}
          onClose={handleCloseKuroshioTvNews}
        />
      )}
      {showNormalHud && (
        <VrWorldLinkNpcModal
          activeNpcId={status.activeWorldLinkNpcId}
          zeroFrontier={zeroFrontier}
          walletBalanceYen={status.wallet.balance}
          onClaimOffBlazeReward={handleClaimOffBlazeReward}
          onPurchaseBrokerItem={handlePurchaseHiddenBrokerSuitItem}
          onClose={handleCloseWorldLinkNpcModal}
        />
      )}
      {/* PHASE 6-ISLAND1b / 6-ISLAND3a: しおかぜ灯台「観光用そうがんきょう」オーバーレイ */}
      {showGameplayHud && status.islandPlay.binocularsActive && (
        <IslandBinocularsOverlay
          active={status.islandPlay.binocularsActive}
          zoom={status.islandPlay.binocularsZoom}
          headingDeg={status.islandPlay.binocularsHeadingDeg}
          cardinal={status.islandPlay.binocularsCardinal}
          landmark={status.islandPlay.binocularsLandmark}
          kuroshioLock={status.islandPlay.kuroshio.binocularLock}
          onSetZoom={handleSetIslandBinocularsZoom}
          onPan={handlePanIslandBinoculars}
          onExit={handleExitIslandBinoculars}
        />
      )}
      {/* PHASE 6-ISLAND2a: しおかぜじま 水上バイク専用 HUD ＆ コース選択／リザルトモーダル */}
      {showNormalHud && status.islandPlay.watercraft.riding && (
        <IslandWatercraftHud
          riding={status.islandPlay.watercraft.riding}
          mode={status.islandPlay.watercraft.mode}
          courseTitle={status.islandPlay.watercraft.courseTitle}
          isChallenge={status.islandPlay.watercraft.isChallenge}
          elapsedMs={status.islandPlay.watercraft.elapsedMs}
          currentRingIndex={status.islandPlay.watercraft.currentRingIndex}
          totalRings={status.islandPlay.watercraft.totalRings}
          combo={status.islandPlay.watercraft.combo}
          speedKmh={status.islandPlay.watercraft.speedKmh}
          boostGauge={status.islandPlay.watercraft.boostGauge}
          isBoosting={status.islandPlay.watercraft.isBoosting}
          isDrifting={status.islandPlay.watercraft.isDrifting}
          sharkWarningLevel={status.islandPlay.watercraft.sharkWarningLevel}
          sharkThreatStage={status.islandPlay.watercraft.sharkThreatStage}
          sharkAttackGauge={status.islandPlay.watercraft.sharkAttackGauge}
          sharkAttackPhase={status.islandPlay.watercraft.sharkAttackPhase}
          nearDockReturn={status.islandPlay.watercraft.nearDockReturn}
          isAirborne={status.islandPlay.watercraft.isAirborne}
          jumpHeightMeters={status.islandPlay.watercraft.jumpHeightMeters}
          airBonusTier={status.islandPlay.watercraft.airBonusTier}
          airBonusLabel={status.islandPlay.watercraft.airBonusLabel}
          airBonusBoostGain={status.islandPlay.watercraft.airBonusBoostGain}
          airBonusAirTimeSec={status.islandPlay.watercraft.airBonusAirTimeSec}
          nextRingIsAerial={status.islandPlay.watercraft.nextRingIsAerial}
          kuroshioBuoyActive={status.islandPlay.kuroshio.act4BuoysActive}
          kuroshioBuoyClearedCount={status.islandPlay.kuroshio.clearedBuoyIds.length}
          kuroshioBuoyTotalCount={KUROSHIO_TOTAL_BUOYS}
          kuroshioNearestBuoyDistM={status.islandPlay.kuroshio.nearestBuoyDistMeters}
          onOpenMenu={handleOpenIslandWatercraftMenu}
          onReturnToPier={handleReturnIslandWatercraftToPier}
        />
      )}
      {showNormalHud && (
        <IslandWatercraftModal
          menuOpen={status.islandPlay.watercraft.menuOpen}
          result={status.islandPlay.watercraft.result}
          sharkGameOver={status.islandPlay.watercraft.sharkGameOver}
          records={status.islandPlay.watercraft.records}
          isRiding={status.islandPlay.watercraft.riding}
          goldSkinUnlocked={status.islandPlay.kuroshio.compassUnlocked}
          goldSkinEnabled={status.islandPlay.kuroshio.watercraftGoldSkin}
          onToggleGoldSkin={handleToggleKuroshioGoldSkin}
          onSelectMode={handleStartIslandWatercraftMode}
          onCloseMenu={handleCloseIslandWatercraftMenu}
          onOpenMenuFromResult={handleOpenIslandWatercraftMenu}
          onReturnToPier={handleReturnIslandWatercraftToPier}
        />
      )}
      {/* PHASE 6-ISLAND2b: しおかぜじま 本格うみづり HUD ＆ 統合モーダル */}
      {showNormalHud && islandFishingActive && (
        <IslandFishingHud
          fishing={status.islandPlay.fishing}
          onAimChange={handleFishingAimChange}
          onActionHeldChange={handleFishingActionHeld}
          onActionTap={handleFishingActionTap}
          onKeepCatch={handleFishingKeepCatch}
          onReleaseCatch={handleFishingReleaseCatch}
          onCastAgain={handleFishingCastAgain}
          onOpenShop={() => handleOpenIslandFishingModal('shop')}
          onExit={handleExitIslandFishing}
        />
      )}
      {showNormalHud && islandFishingModalOpen && (
        <IslandFishingModal
          fishing={status.islandPlay.fishing}
          walletBalance={status.wallet.balance}
          onChangeTab={handleOpenIslandFishingModal}
          onClose={handleCloseIslandFishingModal}
          onRentRod={handleFishingRentRod}
          onBuyRod={handleFishingBuyRod}
          onEquipRod={handleFishingEquipRod}
          onBuyBait={handleFishingBuyBait}
          onEquipBait={handleFishingEquipBait}
          onClaimFreeBait={handleFishingClaimFreeBait}
          onSellItem={handleFishingSellItem}
          onSellAll={handleFishingSellAll}
          onDonateAquarium={handleFishingDonateAquarium}
          onCookFish={handleFishingCookFish}
        />
      )}
      {/* PHASE 7-ZF2 / 7-ZF3: ZERO FRONTIER iPad横画面専用 VRバトルHUD ＆ リッチ戦闘リザルト（Z-カード＆ZC報酬対応） */}
      {showGameplayHud &&
        (zeroFrontier.phase === 'stage' || zeroFrontier.phase === 'result') && (
          <VrCombatHud
            hud={status.vrCombat}
            fps={status.fps}
            diverProfile={zeroFrontier.diverProfile}
            lastProgression={zeroFrontier.lastProgression}
            lastCombatReward={zeroFrontier.lastCombatReward}
            onMoveInput={handleVrCombatMoveInput}
            onLookDelta={handleLookDelta}
            onPulseFireChange={handleVrCombatPulseFireChange}
            onDodgePress={handleVrCombatDodgePress}
            onZeroNovaPress={handleVrCombatZeroNovaPress}
            onActivateTerminal={handleActivateVrTerminal}
            onTogglePause={handleToggleVrStagePause}
            onToggleLowStimulus={handleToggleVrCombatLowStimulus}
            onSkipTutorial={handleSkipVrTutorial}
            onStartMainBattleFromTutorial={handleStartVrMainBattleFromTutorial}
            onSkipDiveComms={handleSkipVrDiveComms}
            onSkipVsCard={handleSkipVrVsCard}
            onSelectEvolution={handleSelectVrEvolution}
            onRestartStage={handleRestartVrStage}
            onAbortStage={handleAbortVrStage}
            onReturnToLobby={handleReturnVrToLobby}
            onExitToCity={handleExitVrToCity}
          />
        )}
      {/* PHASE 7-ZF1 / 7-ZF2 / 7-ZF3: ZERO FRONTIER VR受付ロビー（カード発行機・ショップ・装備）・ブリーフィング・保護者確認・安全ブロック */}
      {(showGameplayHud ||
        zeroFrontier.storyTheaterStageId !== null ||
        zeroFrontier.guardianModalOpen ||
        zeroFrontier.briefingModalOpen ||
        zeroFrontier.blockedBannerMessage !== null) && (
        <VrArenaUiLayer
          status={zeroFrontier}
          fps={status.fps}
          walletBalance={status.wallet.balance}
          combatHudActive={status.vrCombat.active}
          lowStimulus={status.vrCombat.lowStimulus}
          guardianChallenge={
            zeroFrontier.guardianModalOpen
              ? (engineRef.current?.getVrGuardianChallenge() ?? null)
              : null
          }
          onCloseLobby={handleCloseVrLobby}
          onOpenBriefing={handleOpenVrBriefing}
          onCloseBriefing={handleCloseVrBriefing}
          onSetStartWithTutorial={handleSetVrStartWithTutorial}
          onStartStage={handleStartVrStage}
          onRequestAccessMode={handleRequestVrAccessMode}
          onOpenGuardianModal={handleOpenVrGuardianModal}
          onSubmitGuardianAnswer={handleSubmitVrGuardianAnswer}
          onCancelGuardianModal={handleCancelVrGuardianModal}
          onActivateTerminal={handleActivateVrTerminal}
          onTogglePause={handleToggleVrStagePause}
          onRestartStage={handleRestartVrStage}
          onAbortStage={handleAbortVrStage}
          onReturnToLobby={handleReturnVrToLobby}
          onExitToCity={handleExitVrToCity}
          onDismissBanner={handleDismissVrBanner}
          onIssueSingleCard={handleIssueVrSingleCard}
          onIssueBulkNrCards={handleIssueVrBulkNrCards}
          onBuyCardWithYen={handleBuyVrCardWithYen}
          onSellCardForYen={handleSellVrCardForYen}
          onToggleEquipCard={handleToggleEquipVrCard}
          onEquipSuitItem={handleEquipVrSuitItem}
          onPurchaseSuitItem={handlePurchaseVrSuitItem}
          onPlayLobbySe={handlePlayVrLobbySe}
          onOpenStoryTheater={handleOpenVrStoryTheater}
          onCompleteStoryTheater={handleCompleteVrStoryTheater}
          onCloseStoryTheater={handleCloseVrStoryTheater}
        />
      )}
      <div className="build-version-tag" aria-hidden="true">
        BUILD: PHASE 7-ZF3
      </div>
    </div>
  );
}

export default App;
