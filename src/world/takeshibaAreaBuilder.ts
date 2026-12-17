import * as THREE from 'three';
import type { LoadedPedestrianTemplate } from '../pedestrians/pedestrianManager';
import { CollisionWorld, type WorldBounds } from './collisionWorld';
import type { SharedPbrTexturePack } from './sharedPbrTextures';
import {
  TAKESHIBA_BUILDING_COLLIDERS,
  TAKESHIBA_ROOT_NAME,
  TAKESHIBA_WORLD_BOUNDS,
  sampleTakeshibaGroundY,
  type TakeshibaBuildingRect,
} from './takeshibaBaysideConfig';
import {
  createTakeshibaBaysideLife,
  type TakeshibaBaysideLifeHandle,
} from './takeshibaBaysideLife';
import {
  buildTakeshibaBaysideStructures,
  type TakeshibaBaysideStructuresHandle,
} from './takeshibaBaysideStructures';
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

export {
  TAKESHIBA_BUILDING_COLLIDERS,
  TAKESHIBA_ROOT_NAME,
  TAKESHIBA_WORLD_BOUNDS,
  type TakeshibaBuildingRect,
};

export interface TakeshibaAreaHandle {
  readonly root: THREE.Group;
  readonly collisionWorld: CollisionWorld;
  readonly isLoaded: () => boolean;
  readonly isLoading: () => boolean;
  readonly ensureLoaded: () => Promise<void>;
  readonly setActive: (active: boolean) => void;
  readonly setNightFactor: (factor: number) => void;
  readonly updateArea: (dt: number) => void;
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
 * PHASE 6-BAYSIDE1: 竹芝ベイサイドエリア（オリジナル海辺観光・港町区画）の隔離ワールド管理。
 * - 旧 PLATEAU データ（takeshiba_district_lite.glb / 7.7MB）の読込を完全撤去し、
 *   共有 PBR テクスチャ＋軽量プロシージャル建築・InstancedMesh 街具・回転観覧車・揺れる遊覧船・
 *   観光客 NPC 10 名・旋回カモメ 8 羽で構成する。
 * - 初回竹芝乗車時（ensureLoaded / setActive(true)）に 1 回だけ遅延構築し、
 *   元の街滞在中は描画・更新を完全停止して M1 iPad Air 60FPS を維持する。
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
  let baysideLife: TakeshibaBaysideLifeHandle | null = null;
  let loaded = false;
  let isDisposed = false;
  let currentNightFactor = 0;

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
    if (!baysideLife) {
      baysideLife = createTakeshibaBaysideLife(root);
      baysideLife.setNightFactor(currentNightFactor);
      cachedCitizenTemplates.forEach((tpl, modelId) => {
        baysideLife?.attachTemplate(modelId, tpl);
      });
    }
    loaded = true;
  };

  const applyNightFactor = (factor: number): void => {
    currentNightFactor = Math.max(0, Math.min(1, factor));
    returnStation?.setNightFactor(currentNightFactor);
    baysideStructures?.setNightFactor(currentNightFactor);
    baysideLife?.setNightFactor(currentNightFactor);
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
      }
      root.visible = active;
    },
    setNightFactor: applyNightFactor,
    updateArea: (dt: number) => {
      if (!root.visible || isDisposed) return;
      baysideStructures?.update(dt);
      baysideLife?.update(dt);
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
      baysideLife?.dispose();
      baysideLife = null;
      baysideStructures?.dispose();
      baysideStructures = null;
      root.removeFromParent();
    },
  };
}
