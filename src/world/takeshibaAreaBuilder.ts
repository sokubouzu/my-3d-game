import * as THREE from 'three';
import type { LoadedPedestrianTemplate } from '../pedestrians/pedestrianManager';
import { CollisionWorld, type WorldBounds } from './collisionWorld';
import type { SharedPbrTexturePack } from './sharedPbrTextures';
import {
  TAKESHIBA_BUILDING_COLLIDERS,
  TAKESHIBA_ROOT_NAME,
  TAKESHIBA_WORLD_BOUNDS,
  sampleTakeshibaGroundY,
  type BaysideCruiseCourseId,
  type TakeshibaBuildingRect,
} from './takeshibaBaysideConfig';
import {
  createTakeshibaBaysideLife,
  type TakeshibaBaysideLifeHandle,
  type TakeshibaNpcCollisionOut,
  type TakeshibaTalkableNpcOut,
} from './takeshibaBaysideLife';
import {
  createTakeshibaKuroshioBoard,
  type TakeshibaKuroshioBoardHandle,
} from './kuroshioWorldDisplays';
import {
  buildTakeshibaBaysideStructures,
  type TakeshibaBaysideStructuresHandle,
} from './takeshibaBaysideStructures';
import {
  createTakeshibaCruiseBoats,
  type CruiseCameraMode,
  type TakeshibaCruiseBoatsHandle,
} from './takeshibaCruiseBoats';
import {
  createTakeshibaCruiseEvents,
  type CruiseEventAudioHooks,
  type CruiseFireworkFlashOut,
  type TakeshibaCruiseEventsHandle,
} from './takeshibaCruiseEvents';
import {
  buildTakeshibaOceanVisuals,
  type TakeshibaOceanAtmosphereInput,
  type TakeshibaOceanVisualsHandle,
} from './takeshibaOceanVisuals';
import {
  TAKESHIBA_TRAIN_STATION_SPEC,
  buildTrainStationInstance,
  computeTrainStationLayout,
  type StationTrainState,
  type TrainStationHandle,
  type TrainStationMinimapRect,
  type TrainStationRuntimeState,
  type TrainStationSpawnPose,
  type TrainStationUpdateCallbacks,
  type TrainStationWorldPoint,
} from './trainStationBuilder';
import {
  buildTakeshibaVrArenaFacility,
  type VrArenaFacilityHandle,
} from '../vr/vrArenaFacility';
import type { VrDiverRank } from '../vr/vrTypes';

export {
  TAKESHIBA_BUILDING_COLLIDERS,
  TAKESHIBA_ROOT_NAME,
  TAKESHIBA_WORLD_BOUNDS,
  type TakeshibaBuildingRect,
  type CruiseCameraMode,
  type TakeshibaNpcCollisionOut,
  type TakeshibaTalkableNpcOut,
  type CruiseEventAudioHooks,
  type TakeshibaOceanAtmosphereInput,
};

export interface TakeshibaAreaHandle {
  readonly root: THREE.Group;
  readonly collisionWorld: CollisionWorld;
  readonly isLoaded: () => boolean;
  readonly isLoading: () => boolean;
  readonly ensureLoaded: () => Promise<void>;
  readonly setActive: (active: boolean) => void;
  readonly setNightFactor: (factor: number) => void;
  readonly setKuroshioCompleted: (completed: boolean) => void;
  readonly setVrDiverRank: (rank: VrDiverRank) => void;
  readonly syncOceanAtmosphere: (input: TakeshibaOceanAtmosphereInput) => void;
  readonly updateArea: (
    dt: number,
    isCruising?: boolean,
    cruiseProgress01?: number,
    playerX?: number,
    playerZ?: number,
    cruiseCourseId?: BaysideCruiseCourseId | null,
    cruiseAudioHooks?: CruiseEventAudioHooks,
  ) => void;
  readonly resolveNpcCollision: (
    px: number,
    py: number,
    pz: number,
    playerRadius: number,
    out: TakeshibaNpcCollisionOut,
  ) => boolean;
  readonly findNearestTalkableNpc: (
    playerX: number,
    playerZ: number,
    out: TakeshibaTalkableNpcOut,
  ) => boolean;
  readonly beginNpcDialogue: (
    npcId: string,
    playerX: number,
    playerZ: number,
  ) => boolean;
  readonly endNpcDialogue: (npcId: string | null) => void;
  readonly resetCruiseBoatsToDock: () => void;
  readonly getHeroCruiseShipPose: (outPos: THREE.Vector3) => number;
  readonly getCruiseSpeed01: () => number;
  readonly computeCruiseCamera: (
    mode: CruiseCameraMode,
    lookYawOffset: number,
    lookPitchOffset: number,
    overviewDist: number,
    outPos: THREE.Vector3,
    outLookAt: THREE.Vector3,
  ) => boolean;
  readonly attachCitizenTemplate: (
    modelId: string,
    template: LoadedPedestrianTemplate,
  ) => void;
  readonly getTicketMachinePos: () => TrainStationWorldPoint;
  readonly getTicketGatePos: () => TrainStationWorldPoint;
  readonly getBoardingPos: () => TrainStationWorldPoint;
  readonly getArrivalSpawnPose: () => TrainStationSpawnPose;
  readonly getStationMinimapRect: () => TrainStationMinimapRect;
  readonly getBuildingRects: () => readonly TakeshibaBuildingRect[];
  readonly updateStation: (
    dt: number,
    nowMs: number,
    playerX: number,
    playerY: number,
    playerZ: number,
    hasTicket: boolean,
    canInteractOnFoot: boolean,
    callbacks?: TrainStationUpdateCallbacks,
  ) => TrainStationRuntimeState | null;
  readonly tryOpenGateManually: (
    hasTicket: boolean,
    fromPlatformSide: boolean,
  ) => 'opened' | 'blocked';
  readonly startTrainDeparture: () => void;
  readonly triggerArrivalStop: () => void;
  readonly resetStationState: () => void;
  readonly getTrainState: () => StationTrainState;
  readonly getTrainWorldCenter: (out: THREE.Vector3) => THREE.Vector3;
  readonly dispose: () => void;
}

/**
 * PHASE 6-BAYSIDE1 / 6-BAYSIDE2: 竹芝ベイサイドエリア（オリジナル海辺観光・港町区画＋東京湾遊覧船クルーズ）の隔離ワールド管理。
 * - 初回竹芝乗車時（ensureLoaded / setActive(true)）に 1 回だけ遅延構築＆船 GLB（pirate_ship.glb / tow_boat_lite.glb）を遅延ロードし、
 *   元の街滞在中は描画・更新・音声を完全停止して M1 iPad Air 60FPS を維持する。
 */
export function createTakeshibaAreaController(
  scene: THREE.Scene,
  maxAnisotropy: number,
  options: {
    sharedPbr?: SharedPbrTexturePack;
  } = {},
): TakeshibaAreaHandle {
  const root = new THREE.Group();
  root.name = TAKESHIBA_ROOT_NAME;
  root.visible = false;
  scene.add(root);

  const bounds: WorldBounds = {
    minX: TAKESHIBA_WORLD_BOUNDS.minX,
    maxX: TAKESHIBA_WORLD_BOUNDS.maxX,
    minZ: TAKESHIBA_WORLD_BOUNDS.minZ,
    maxZ: TAKESHIBA_WORLD_BOUNDS.maxZ,
  };

  // 竹芝エリア専用 CollisionWorld（市街地歩道プロファイル無効・完全独立 OBB 空間）
  const collisionWorld = new CollisionWorld(90, bounds, false);
  collisionWorld.addGroundHeightProvider((x, z) => sampleTakeshibaGroundY(x, z));

  let returnStation: TrainStationHandle | null = null;
  let baysideStructures: TakeshibaBaysideStructuresHandle | null = null;
  let oceanVisuals: TakeshibaOceanVisualsHandle | null = null;
  let baysideLife: TakeshibaBaysideLifeHandle | null = null;
  let cruiseBoats: TakeshibaCruiseBoatsHandle | null = null;
  let cruiseEvents: TakeshibaCruiseEventsHandle | null = null;
  let kuroshioBoard: TakeshibaKuroshioBoardHandle | null = null;
  let vrArenaFacility: VrArenaFacilityHandle | null = null;
  let kuroshioCompleted = false;
  let currentVrDiverRank: VrDiverRank = 'UNRANKED';
  let loaded = false;
  let isDisposed = false;
  let currentNightFactor = 0;

  const heroShipPosScratch = new THREE.Vector3();
  const fwFlashScratch: CruiseFireworkFlashOut = {
    x: 0,
    y: 50,
    z: -200,
    color: new THREE.Color(0x000000),
    intensity: 0,
  };
  const zeroFlashColor = new THREE.Color(0x000000);

  // 既存 PedestrianManager から共有される Mixamo 市民テンプレートのキャッシュ
  const cachedCitizenTemplates = new Map<string, LoadedPedestrianTemplate>();

  // 起動時に 3D メッシュを生成せず駅のインタラクト・スポーン・ミニマップ座標のみ事前算出
  const stationLayout = computeTrainStationLayout(TAKESHIBA_TRAIN_STATION_SPEC);

  const ensureReturnStation = (): TrainStationHandle => {
    if (!returnStation) {
      returnStation = buildTrainStationInstance(
        root,
        collisionWorld,
        TAKESHIBA_TRAIN_STATION_SPEC,
        maxAnisotropy,
        { sharedPbr: options.sharedPbr },
      );
      returnStation.setNightFactor(currentNightFactor);
    }
    return returnStation;
  };

  const ensureBaysideBuilt = (): void => {
    if (isDisposed) return;
    ensureReturnStation();
    if (!baysideStructures) {
      baysideStructures = buildTakeshibaBaysideStructures(
        root,
        collisionWorld,
        maxAnisotropy,
        options.sharedPbr,
      );
      baysideStructures.setNightFactor(currentNightFactor);
    }
    if (!oceanVisuals) {
      oceanVisuals = buildTakeshibaOceanVisuals(
        root,
        maxAnisotropy,
        options.sharedPbr,
      );
      oceanVisuals.setNightFactor(currentNightFactor);
    }
    if (!baysideLife) {
      baysideLife = createTakeshibaBaysideLife(root);
      baysideLife.setNightFactor(currentNightFactor);
      cachedCitizenTemplates.forEach((tpl, modelId) => {
        baysideLife?.attachTemplate(modelId, tpl);
      });
    }
    if (!cruiseBoats) {
      cruiseBoats = createTakeshibaCruiseBoats(root);
      cruiseBoats.setNightFactor(currentNightFactor);
    }
    if (!cruiseEvents) {
      cruiseEvents = createTakeshibaCruiseEvents(root);
    }
    if (!kuroshioBoard) {
      kuroshioBoard = createTakeshibaKuroshioBoard(
        root,
        collisionWorld,
        maxAnisotropy,
        options.sharedPbr,
      );
      kuroshioBoard.setCompleted(kuroshioCompleted);
      kuroshioBoard.setNightFactor(currentNightFactor);
    }
    if (!vrArenaFacility) {
      vrArenaFacility = buildTakeshibaVrArenaFacility(
        root,
        collisionWorld,
        maxAnisotropy,
      );
      vrArenaFacility.setNightFactor(currentNightFactor);
      vrArenaFacility.setDiverRank(currentVrDiverRank);
    }
    // PHASE 6-BAYSIDE2 / FIX-OCEAN1-POLISH: 竹芝初回進入時にのみ船・イルカ・クジラ GLB を遅延ロード（元の街起動負荷・VRAM 0）
    cruiseBoats.ensureModelsLoaded();
    cruiseEvents.ensureModelsLoaded();
    loaded = true;
  };

  const applyNightFactor = (factor: number): void => {
    currentNightFactor = Math.max(0, Math.min(1, factor));
    returnStation?.setNightFactor(currentNightFactor);
    baysideStructures?.setNightFactor(currentNightFactor);
    oceanVisuals?.setNightFactor(currentNightFactor);
    baysideLife?.setNightFactor(currentNightFactor);
    cruiseBoats?.setNightFactor(currentNightFactor);
    kuroshioBoard?.setNightFactor(currentNightFactor);
    vrArenaFacility?.setNightFactor(currentNightFactor);
  };

  const ensureLoaded = (): Promise<void> => {
    ensureBaysideBuilt();
    return Promise.resolve();
  };

  return {
    root,
    collisionWorld,
    isLoaded: () => loaded,
    isLoading: () => false,
    ensureLoaded,
    setActive: (active: boolean) => {
      if (active) {
        ensureBaysideBuilt();
      } else {
        cruiseBoats?.resetToDock();
        cruiseEvents?.reset();
        oceanVisuals?.setFireworkFlash(0, 50, -200, zeroFlashColor, 0);
      }
      root.visible = active;
    },
    setNightFactor: applyNightFactor,
    setKuroshioCompleted: (completed: boolean) => {
      kuroshioCompleted = completed;
      kuroshioBoard?.setCompleted(completed);
    },
    setVrDiverRank: (rank: VrDiverRank) => {
      currentVrDiverRank = rank;
      vrArenaFacility?.setDiverRank(rank);
    },
    syncOceanAtmosphere: (input: TakeshibaOceanAtmosphereInput) => {
      oceanVisuals?.syncAtmosphere(input);
    },
    updateArea: (
      dt: number,
      isCruising = false,
      cruiseProgress01 = 0,
      playerX?: number,
      playerZ?: number,
      cruiseCourseId: BaysideCruiseCourseId | null = null,
      cruiseAudioHooks?: CruiseEventAudioHooks,
    ) => {
      if (!root.visible || isDisposed) return;
      baysideStructures?.update(dt);
      vrArenaFacility?.update(dt, playerX, playerZ);
      oceanVisuals?.update(dt);
      const oceanTime = oceanVisuals?.getElapsedSec() ?? 0;
      baysideLife?.update(dt, playerX, playerZ);
      cruiseBoats?.update(dt, isCruising, cruiseProgress01, oceanTime);
      if (cruiseEvents) {
        const shipYaw = cruiseBoats
          ? cruiseBoats.getHeroShipPose(heroShipPosScratch)
          : -Math.PI * 0.5;
        cruiseEvents.update(
          dt,
          oceanTime,
          isCruising,
          cruiseCourseId,
          cruiseProgress01,
          heroShipPosScratch,
          shipYaw,
          cruiseAudioHooks,
        );
        if (oceanVisuals) {
          if (cruiseEvents.getFireworkFlash(fwFlashScratch)) {
            oceanVisuals.setFireworkFlash(
              fwFlashScratch.x,
              fwFlashScratch.y,
              fwFlashScratch.z,
              fwFlashScratch.color,
              fwFlashScratch.intensity,
            );
          } else {
            oceanVisuals.setFireworkFlash(0, 50, -200, zeroFlashColor, 0);
          }
        }
      }
    },
    resolveNpcCollision: (
      px: number,
      py: number,
      pz: number,
      playerRadius: number,
      out: TakeshibaNpcCollisionOut,
    ) => {
      if (!root.visible || isDisposed || !baysideLife) {
        out.x = px;
        out.z = pz;
        out.collided = false;
        return false;
      }
      return baysideLife.resolveNpcCollision(px, py, pz, playerRadius, out);
    },
    findNearestTalkableNpc: (
      playerX: number,
      playerZ: number,
      out: TakeshibaTalkableNpcOut,
    ) => {
      if (!root.visible || isDisposed || !baysideLife) {
        out.found = false;
        out.npcId = '';
        out.speakerName = '';
        out.speakerSubtitle = '';
        out.dialogueRole = 'tourist_plaza';
        out.distanceMeters = Infinity;
        out.x = 0;
        out.z = 0;
        return false;
      }
      return baysideLife.findNearestTalkableNpc(playerX, playerZ, out);
    },
    beginNpcDialogue: (npcId: string, playerX: number, playerZ: number) => {
      if (!root.visible || isDisposed || !baysideLife) return false;
      return baysideLife.beginNpcDialogue(npcId, playerX, playerZ);
    },
    endNpcDialogue: (npcId: string | null) => {
      baysideLife?.endNpcDialogue(npcId);
    },
    resetCruiseBoatsToDock: () => {
      cruiseBoats?.resetToDock();
      cruiseEvents?.reset();
      oceanVisuals?.setFireworkFlash(0, 50, -200, zeroFlashColor, 0);
    },
    getHeroCruiseShipPose: (outPos: THREE.Vector3) => {
      if (cruiseBoats) {
        return cruiseBoats.getHeroShipPose(outPos);
      }
      outPos.set(-7.0, 0, -68.5);
      return -Math.PI * 0.5;
    },
    getCruiseSpeed01: () => cruiseBoats?.getCruiseSpeed01() ?? 0,
    computeCruiseCamera: (
      mode: CruiseCameraMode,
      lookYawOffset: number,
      lookPitchOffset: number,
      overviewDist: number,
      outPos: THREE.Vector3,
      outLookAt: THREE.Vector3,
    ) => {
      if (!cruiseBoats) return false;
      cruiseBoats.computeCruiseCamera(
        mode,
        lookYawOffset,
        lookPitchOffset,
        overviewDist,
        outPos,
        outLookAt,
      );
      return true;
    },
    attachCitizenTemplate: (
      modelId: string,
      template: LoadedPedestrianTemplate,
    ) => {
      if (isDisposed) return;
      cachedCitizenTemplates.set(modelId, template);
      baysideLife?.attachTemplate(modelId, template);
    },
    getTicketMachinePos: () =>
      returnStation ? returnStation.ticketMachinePos : stationLayout.ticketMachinePos,
    getTicketGatePos: () =>
      returnStation ? returnStation.ticketGatePos : stationLayout.ticketGatePos,
    getBoardingPos: () =>
      returnStation ? returnStation.boardingPos : stationLayout.boardingPos,
    getArrivalSpawnPose: () =>
      returnStation ? returnStation.arrivalSpawnPose : stationLayout.arrivalSpawnPose,
    getStationMinimapRect: () =>
      returnStation ? returnStation.minimapRect : stationLayout.minimapRect,
    getBuildingRects: () => TAKESHIBA_BUILDING_COLLIDERS,
    updateStation: (
      dt: number,
      nowMs: number,
      playerX: number,
      playerY: number,
      playerZ: number,
      hasTicket: boolean,
      canInteractOnFoot: boolean,
      callbacks?: TrainStationUpdateCallbacks,
    ) => {
      if (!returnStation) return null;
      return returnStation.update(
        dt,
        nowMs,
        playerX,
        playerY,
        playerZ,
        hasTicket,
        canInteractOnFoot,
        callbacks,
      );
    },
    tryOpenGateManually: (hasTicket: boolean, fromPlatformSide: boolean) => {
      if (!returnStation) return 'blocked';
      return returnStation.tryOpenGateManually(hasTicket, fromPlatformSide);
    },
    startTrainDeparture: () => {
      returnStation?.startTrainDeparture();
    },
    triggerArrivalStop: () => {
      ensureBaysideBuilt();
      returnStation?.triggerArrivalStop();
    },
    resetStationState: () => {
      returnStation?.resetStationState();
    },
    getTrainState: () => returnStation?.getTrainState() ?? 'away',
    getTrainWorldCenter: (out: THREE.Vector3) => {
      if (returnStation) {
        return returnStation.getTrainWorldCenter(out);
      }
      return out.set(
        stationLayout.boardingPos.x,
        stationLayout.boardingPos.y + 1.4,
        stationLayout.boardingPos.z,
      );
    },
    dispose: () => {
      isDisposed = true;
      cachedCitizenTemplates.clear();
      returnStation?.dispose();
      returnStation = null;
      cruiseEvents?.dispose();
      cruiseEvents = null;
      cruiseBoats?.dispose();
      cruiseBoats = null;
      kuroshioBoard?.dispose();
      kuroshioBoard = null;
      vrArenaFacility?.dispose();
      vrArenaFacility = null;
      baysideLife?.dispose();
      baysideLife = null;
      oceanVisuals?.dispose();
      oceanVisuals = null;
      baysideStructures?.dispose();
      baysideStructures = null;
      root.removeFromParent();
    },
  };
}
