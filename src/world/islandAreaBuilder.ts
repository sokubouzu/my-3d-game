import * as THREE from 'three';
import type { LoadedPedestrianTemplate } from '../pedestrians/pedestrianManager';
import { CollisionWorld, type WorldBounds } from './collisionWorld';
import type { SharedPbrTexturePack } from './sharedPbrTextures';
import type { TakeshibaOceanAtmosphereInput } from './takeshibaOceanVisuals';
import {
  ISLAND_ARRIVAL_SPAWN_POSE,
  ISLAND_BUILDING_COLLIDERS,
  ISLAND_ROOT_NAME,
  ISLAND_WORLD_BOUNDS,
  sampleIslandGroundY,
  type IslandBuildingRect,
  type IslandPointPose,
} from './islandAreaConfig';
import {
  createIslandGlbAssets,
  type IslandGlbAssetsHandle,
  type IslandVoyageDirection,
} from './islandGlbAssets';
import {
  createIslandLife,
  type IslandLifeHandle,
  type IslandNpcCollisionOut,
  type IslandTalkableNpcOut,
} from './islandLife';
import {
  buildIslandStructuresAndProps,
  type IslandStructuresHandle,
} from './islandStructuresAndProps';
import {
  buildIslandTerrainAndOcean,
  type IslandTerrainAndOceanHandle,
} from './islandTerrainAndOcean';
import {
  createIslandTextureBundle,
  type IslandTextureBundle,
} from './islandTextures';
import {
  buildIslandPlayProps,
  type IslandPlayPropsHandle,
} from './islandTreasureProps';
import {
  buildIslandWatercraftVisuals,
  type IslandWatercraftVisualsHandle,
} from './islandWatercraftVisuals';
import {
  buildIslandFishingVisuals,
  type IslandFishingVisualsHandle,
} from './islandFishingVisuals';
import {
  buildIslandKuroshioVisuals,
  type IslandKuroshioVisualsHandle,
} from './islandKuroshioVisuals';
import type { WatercraftSimState } from '../gameplay/islandWatercraftLogic';
import type {
  FishingSimState,
  FishingSpotId,
  NaburaState,
} from '../gameplay/islandFishingLogic';
import type {
  KuroshioBuoyId,
  KuroshioFragmentId,
  KuroshioStage,
} from '../gameplay/kuroshioMysteryLogic';

export {
  ISLAND_ARRIVAL_SPAWN_POSE,
  ISLAND_BUILDING_COLLIDERS,
  ISLAND_ROOT_NAME,
  ISLAND_WORLD_BOUNDS,
  type IslandBuildingRect,
  type IslandNpcCollisionOut,
  type IslandTalkableNpcOut,
  type IslandVoyageDirection,
};

export interface IslandAreaHandle {
  readonly root: THREE.Group;
  readonly collisionWorld: CollisionWorld;
  readonly isLoaded: () => boolean;
  readonly isLoading: () => boolean;
  readonly ensureLoaded: () => Promise<void>;
  readonly setActive: (active: boolean) => void;
  readonly setNightFactor: (factor: number) => void;
  readonly syncOceanAtmosphere: (input: TakeshibaOceanAtmosphereInput) => void;
  readonly updateArea: (
    dt: number,
    voyageDirection?: IslandVoyageDirection,
    voyageProgress01?: number,
    playerX?: number,
    playerZ?: number,
  ) => void;
  readonly resolveNpcCollision: (
    px: number,
    py: number,
    pz: number,
    playerRadius: number,
    out: IslandNpcCollisionOut,
  ) => boolean;
  readonly findNearestTalkableNpc: (
    playerX: number,
    playerZ: number,
    out: IslandTalkableNpcOut,
    playerY?: number,
  ) => boolean;
  readonly beginNpcDialogue: (
    npcId: string,
    playerX: number,
    playerZ: number,
  ) => boolean;
  readonly endNpcDialogue: (npcId: string | null) => void;
  readonly getShipPose: (outPos: THREE.Vector3) => number;
  readonly getSharkWorldPosition: (outPos: THREE.Vector3) => boolean;
  readonly setSharkWatercraftContext: (
    active: boolean,
    x: number,
    z: number,
    vx: number,
    vz: number,
    allowStalk: boolean,
    alertLevel?: number,
    surgeTimerSec?: number,
  ) => void;
  readonly triggerSharkBreach: (targetX: number, targetZ: number) => void;
  readonly triggerSharkFishingPass: (
    focusX: number,
    focusZ: number,
    dirX: number,
    dirZ: number,
  ) => void;
  readonly resetSharkPatrol: () => void;
  readonly consumeSharkBreachImpact: (outPos: THREE.Vector3) => boolean;
  readonly setDiscoveredTreasureIds: (ids: readonly string[]) => void;
  readonly triggerTreasureDiscoveryEffect: (treasureId: string) => void;
  readonly setTreasureSparkleTarget: (treasureId: string | null) => void;
  readonly setBinocularsHeadAim: (yawRad: number, pitchRad: number) => void;
  readonly setBinocularsVisible: (visible: boolean) => void;
  readonly getOceanElapsedSec: () => number;
  readonly getWatercraftRiderAnchor: () => THREE.Group | null;
  readonly syncWatercraftVisuals: (
    dt: number,
    sim: WatercraftSimState,
    cameraQuat?: THREE.Quaternion,
  ) => void;
  readonly triggerWatercraftRingFlash: () => void;
  readonly triggerWatercraftSplash: (intensity?: number) => void;
  readonly triggerWatercraftLandingSplash: (
    wx: number,
    wz: number,
    intensity?: number,
  ) => void;
  readonly triggerWatercraftWaterColumn: (
    wx: number,
    wz: number,
    intensity?: number,
  ) => void;
  readonly clearWatercraftSpray: () => void;
  readonly syncFishingVisuals: (
    dt: number,
    sim: FishingSimState,
    nabura: NaburaState,
    playerPos: THREE.Vector3,
    playerYaw: number,
    cameraQuat?: THREE.Quaternion,
    kuroshioAct3Ready?: boolean,
    isNightMode?: boolean,
  ) => void;
  readonly triggerFishingWaterSplash: (
    wx: number,
    wz: number,
    intensity?: number,
  ) => void;
  readonly triggerBbqCookSteam: () => void;
  readonly showFishingCatchReveal: (speciesId: string, sizeCm: number) => void;
  readonly hideFishingCatchReveal: () => void;
  readonly setFishingHiddenSpotMarker: (spotId: FishingSpotId | null) => void;
  readonly setWatercraftGoldSkin: (enabled: boolean) => void;
  readonly syncKuroshioMysteryState: (
    stage: KuroshioStage,
    foundFragments: readonly KuroshioFragmentId[],
    clearedBuoyIds?: readonly string[],
    hideAct4BuoysForChallenge?: boolean,
  ) => void;
  readonly triggerKuroshioBuoyClearFlash: (buoyId: KuroshioBuoyId) => void;
  readonly startKuroshioUnlockCinematic: () => void;
  readonly computeKuroshioUnlockCamera: (
    outPos: THREE.Vector3,
    outLookAt: THREE.Vector3,
  ) => boolean;
  readonly computeVoyageCamera: (
    mode: 'deck' | 'overview',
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
  readonly getArrivalSpawnPose: () => IslandPointPose;
  readonly dispose: () => void;
}

/**
 * PHASE 6-ISLAND1a: しおかぜじま（潮風島）の完全隔離ワールドコントローラー。
 * - 初回渡航時（ensureLoaded / setActive(true)）まで 3D メッシュ・テクスチャ・GLB を一切生成・ロードせず、
 *   元の街／竹芝滞在中は描画・更新・衝突・VRAM を完全ゼロに保つ。
 */
export function createIslandAreaController(
  scene: THREE.Scene,
  maxAnisotropy: number,
  options: {
    sharedPbr?: SharedPbrTexturePack;
  } = {},
): IslandAreaHandle {
  const root = new THREE.Group();
  root.name = ISLAND_ROOT_NAME;
  root.visible = false;
  scene.add(root);

  const bounds: WorldBounds = {
    minX: ISLAND_WORLD_BOUNDS.minX,
    maxX: ISLAND_WORLD_BOUNDS.maxX,
    minZ: ISLAND_WORLD_BOUNDS.minZ,
    maxZ: ISLAND_WORLD_BOUNDS.maxZ,
  };

  const collisionWorld = new CollisionWorld(80, bounds, false);
  collisionWorld.addGroundHeightProvider((x, z) => sampleIslandGroundY(x, z));

  let texBundle: IslandTextureBundle | null = null;
  let terrainOcean: IslandTerrainAndOceanHandle | null = null;
  let structures: IslandStructuresHandle | null = null;
  let glbAssets: IslandGlbAssetsHandle | null = null;
  let islandLife: IslandLifeHandle | null = null;
  let playProps: IslandPlayPropsHandle | null = null;
  let watercraftVisuals: IslandWatercraftVisualsHandle | null = null;
  let fishingVisuals: IslandFishingVisualsHandle | null = null;
  let kuroshioVisuals: IslandKuroshioVisualsHandle | null = null;

  let loaded = false;
  let disposed = false;
  let currentNightFactor = 0;
  let cachedDiscoveredTreasureIds: readonly string[] = [];
  let cachedBinocularsVisible = true;
  let cachedKuroshioStage: KuroshioStage = 'not_started';
  let cachedKuroshioFragments: readonly KuroshioFragmentId[] = [];
  let cachedKuroshioClearedBuoyIds: readonly string[] = [];
  let cachedHideBuoysForChallenge = false;
  let cachedWatercraftGoldSkin = false;

  const cachedCitizenTemplates = new Map<string, LoadedPedestrianTemplate>();

  const ensureBuilt = (): void => {
    if (disposed) return;
    if (!texBundle) {
      texBundle = createIslandTextureBundle(maxAnisotropy);
    }
    if (!terrainOcean) {
      terrainOcean = buildIslandTerrainAndOcean(root, texBundle, options.sharedPbr);
      terrainOcean.setNightFactor(currentNightFactor);
    }
    if (!structures) {
      structures = buildIslandStructuresAndProps(
        root,
        collisionWorld,
        maxAnisotropy,
        texBundle,
        options.sharedPbr,
      );
      structures.setNightFactor(currentNightFactor);
    }
    if (!glbAssets) {
      glbAssets = createIslandGlbAssets(root, collisionWorld);
    }
    if (!playProps) {
      playProps = buildIslandPlayProps(
        root,
        collisionWorld,
        texBundle,
        options.sharedPbr,
      );
      playProps.setDiscoveredTreasureIds(cachedDiscoveredTreasureIds);
      playProps.setBinocularsVisible(cachedBinocularsVisible);
    }
    if (!watercraftVisuals) {
      watercraftVisuals = buildIslandWatercraftVisuals(
        root,
        collisionWorld,
        maxAnisotropy,
        texBundle,
        options.sharedPbr,
      );
      watercraftVisuals.setNightFactor(currentNightFactor);
      watercraftVisuals.setGoldSkinEnabled(cachedWatercraftGoldSkin);
    }
    if (!fishingVisuals) {
      fishingVisuals = buildIslandFishingVisuals(
        root,
        collisionWorld,
        maxAnisotropy,
        texBundle,
        options.sharedPbr,
      );
      fishingVisuals.setNightFactor(currentNightFactor);
    }
    if (!kuroshioVisuals) {
      kuroshioVisuals = buildIslandKuroshioVisuals(
        root,
        collisionWorld,
        maxAnisotropy,
        texBundle,
        options.sharedPbr,
      );
      kuroshioVisuals.setNightFactor(currentNightFactor);
      kuroshioVisuals.syncMysteryState(
        cachedKuroshioStage,
        cachedKuroshioFragments,
        cachedKuroshioClearedBuoyIds,
        cachedHideBuoysForChallenge,
      );
    }
    if (!islandLife) {
      islandLife = createIslandLife(root);
      cachedCitizenTemplates.forEach((tpl, modelId) => {
        islandLife?.attachTemplate(modelId, tpl);
      });
    }
    loaded = true;
  };

  const applyNightFactor = (factor: number): void => {
    currentNightFactor = Math.max(0, Math.min(1, factor));
    terrainOcean?.setNightFactor(currentNightFactor);
    structures?.setNightFactor(currentNightFactor);
    watercraftVisuals?.setNightFactor(currentNightFactor);
    fishingVisuals?.setNightFactor(currentNightFactor);
    kuroshioVisuals?.setNightFactor(currentNightFactor);
  };

  return {
    root,
    collisionWorld,
    isLoaded: () => loaded,
    isLoading: () => glbAssets?.isLoading() ?? false,
    ensureLoaded: () => {
      ensureBuilt();
      const p1 = glbAssets ? glbAssets.ensureLoaded() : Promise.resolve();
      const p2 = watercraftVisuals ? watercraftVisuals.ensureLoaded() : Promise.resolve();
      return Promise.all([p1, p2]).then(() => undefined);
    },
    setActive: (active: boolean) => {
      if (active) {
        ensureBuilt();
        void glbAssets?.ensureLoaded();
        void watercraftVisuals?.ensureLoaded();
      }
      root.visible = active;
    },
    setNightFactor: applyNightFactor,
    syncOceanAtmosphere: (input: TakeshibaOceanAtmosphereInput) => {
      terrainOcean?.syncAtmosphere(input);
    },
    updateArea: (
      dt: number,
      voyageDirection: IslandVoyageDirection = 'none',
      voyageProgress01 = 0,
      playerX?: number,
      playerZ?: number,
    ) => {
      if (!root.visible || disposed) return;
      terrainOcean?.update(dt);
      const oceanTime = terrainOcean?.getElapsedSec() ?? 0;
      structures?.update(dt);
      glbAssets?.update(dt, oceanTime, voyageDirection, voyageProgress01);
      playProps?.update(dt);
      kuroshioVisuals?.update(dt, oceanTime);
      islandLife?.update(dt, playerX, playerZ);
    },
    resolveNpcCollision: (
      px: number,
      py: number,
      pz: number,
      playerRadius: number,
      out: IslandNpcCollisionOut,
    ) => {
      if (!root.visible || disposed || !islandLife) {
        out.x = px;
        out.z = pz;
        out.collided = false;
        return false;
      }
      return islandLife.resolveNpcCollision(px, py, pz, playerRadius, out);
    },
    findNearestTalkableNpc: (
      playerX: number,
      playerZ: number,
      out: IslandTalkableNpcOut,
      playerY?: number,
    ) => {
      if (!root.visible || disposed || !islandLife) {
        out.found = false;
        out.npcId = '';
        out.speakerName = '';
        out.speakerSubtitle = '';
        out.dialogueRole = 'island_tourist_pier';
        out.distanceMeters = Infinity;
        out.x = 0;
        out.y = 0;
        out.z = 0;
        return false;
      }
      return islandLife.findNearestTalkableNpc(playerX, playerZ, out, playerY);
    },
    beginNpcDialogue: (npcId: string, playerX: number, playerZ: number) => {
      if (!root.visible || disposed || !islandLife) return false;
      return islandLife.beginNpcDialogue(npcId, playerX, playerZ);
    },
    endNpcDialogue: (npcId: string | null) => {
      islandLife?.endNpcDialogue(npcId);
    },
    getShipPose: (outPos: THREE.Vector3) => {
      if (glbAssets) return glbAssets.getShipPose(outPos);
      outPos.set(-34, -1.25, 62.5);
      return Math.PI * 0.5;
    },
    getSharkWorldPosition: (outPos: THREE.Vector3) => {
      if (!glbAssets) return false;
      return glbAssets.getSharkWorldPosition(outPos);
    },
    setSharkWatercraftContext: (
      active: boolean,
      x: number,
      z: number,
      vx: number,
      vz: number,
      allowStalk: boolean,
      alertLevel?: number,
      surgeTimerSec?: number,
    ) => {
      glbAssets?.setSharkWatercraftContext(
        active,
        x,
        z,
        vx,
        vz,
        allowStalk,
        alertLevel,
        surgeTimerSec,
      );
    },
    triggerSharkBreach: (targetX: number, targetZ: number) => {
      glbAssets?.triggerSharkBreach(targetX, targetZ);
    },
    triggerSharkFishingPass: (
      focusX: number,
      focusZ: number,
      dirX: number,
      dirZ: number,
    ) => {
      glbAssets?.triggerSharkFishingPass(focusX, focusZ, dirX, dirZ);
    },
    resetSharkPatrol: () => {
      glbAssets?.resetSharkPatrol();
    },
    consumeSharkBreachImpact: (outPos: THREE.Vector3) => {
      if (!glbAssets) return false;
      return glbAssets.consumeSharkBreachImpact(outPos);
    },
    setDiscoveredTreasureIds: (ids: readonly string[]) => {
      cachedDiscoveredTreasureIds = ids;
      playProps?.setDiscoveredTreasureIds(ids);
    },
    triggerTreasureDiscoveryEffect: (treasureId: string) => {
      playProps?.triggerTreasureDiscoveryEffect(treasureId);
    },
    setTreasureSparkleTarget: (treasureId: string | null) => {
      playProps?.setTreasureSparkleTarget(treasureId);
    },
    setBinocularsHeadAim: (yawRad: number, pitchRad: number) => {
      playProps?.setBinocularsHeadAim(yawRad, pitchRad);
    },
    setBinocularsVisible: (visible: boolean) => {
      cachedBinocularsVisible = visible;
      playProps?.setBinocularsVisible(visible);
    },
    getOceanElapsedSec: () => terrainOcean?.getElapsedSec() ?? 0,
    getWatercraftRiderAnchor: () => {
      ensureBuilt();
      return watercraftVisuals?.getRiderAnchor() ?? null;
    },
    syncWatercraftVisuals: (
      dt: number,
      sim: WatercraftSimState,
      cameraQuat?: THREE.Quaternion,
    ) => {
      if (!root.visible || disposed || !watercraftVisuals) return;
      watercraftVisuals.syncState(
        dt,
        terrainOcean?.getElapsedSec() ?? 0,
        sim,
        cameraQuat,
      );
    },
    triggerWatercraftRingFlash: () => {
      watercraftVisuals?.triggerRingPassFlash();
    },
    triggerWatercraftSplash: (intensity?: number) => {
      watercraftVisuals?.triggerSplashBurst(intensity);
    },
    triggerWatercraftLandingSplash: (
      wx: number,
      wz: number,
      intensity?: number,
    ) => {
      watercraftVisuals?.triggerLandingSplashBurst(wx, wz, intensity);
    },
    triggerWatercraftWaterColumn: (
      wx: number,
      wz: number,
      intensity?: number,
    ) => {
      watercraftVisuals?.triggerWaterColumnBurst(wx, wz, intensity);
    },
    clearWatercraftSpray: () => {
      watercraftVisuals?.clearSpray();
    },
    syncFishingVisuals: (
      dt: number,
      sim: FishingSimState,
      nabura: NaburaState,
      playerPos: THREE.Vector3,
      playerYaw: number,
      cameraQuat?: THREE.Quaternion,
      kuroshioAct3Ready?: boolean,
      isNightMode?: boolean,
    ) => {
      if (!root.visible || disposed || !fishingVisuals) return;
      fishingVisuals.syncFishingVisuals(
        dt,
        terrainOcean?.getElapsedSec() ?? 0,
        sim,
        nabura,
        playerPos,
        playerYaw,
        cameraQuat,
        kuroshioAct3Ready,
        isNightMode,
      );
    },
    triggerFishingWaterSplash: (
      wx: number,
      wz: number,
      intensity?: number,
    ) => {
      fishingVisuals?.triggerWaterSplash(wx, wz, intensity);
    },
    triggerBbqCookSteam: () => {
      fishingVisuals?.triggerBbqCookSteam();
    },
    showFishingCatchReveal: (speciesId: string, sizeCm: number) => {
      fishingVisuals?.showCatchReveal(speciesId, sizeCm);
    },
    hideFishingCatchReveal: () => {
      fishingVisuals?.hideCatchReveal();
    },
    setFishingHiddenSpotMarker: (spotId: FishingSpotId | null) => {
      fishingVisuals?.setHiddenSpotMarker(spotId);
    },
    setWatercraftGoldSkin: (enabled: boolean) => {
      cachedWatercraftGoldSkin = enabled;
      watercraftVisuals?.setGoldSkinEnabled(enabled);
    },
    syncKuroshioMysteryState: (
      stage: KuroshioStage,
      foundFragments: readonly KuroshioFragmentId[],
      clearedBuoyIds: readonly string[] = [],
      hideAct4BuoysForChallenge = false,
    ) => {
      cachedKuroshioStage = stage;
      cachedKuroshioFragments = foundFragments;
      cachedKuroshioClearedBuoyIds = clearedBuoyIds;
      cachedHideBuoysForChallenge = hideAct4BuoysForChallenge;
      kuroshioVisuals?.syncMysteryState(
        stage,
        foundFragments,
        clearedBuoyIds,
        hideAct4BuoysForChallenge,
      );
    },
    triggerKuroshioBuoyClearFlash: (buoyId: KuroshioBuoyId) => {
      kuroshioVisuals?.triggerBuoyClearFlash(buoyId);
    },
    startKuroshioUnlockCinematic: () => {
      ensureBuilt();
      kuroshioVisuals?.startUnlockCinematic();
    },
    computeKuroshioUnlockCamera: (
      outPos: THREE.Vector3,
      outLookAt: THREE.Vector3,
    ) => {
      return kuroshioVisuals?.computeUnlockCinematicCamera(outPos, outLookAt) ?? false;
    },
    computeVoyageCamera: (
      mode: 'deck' | 'overview',
      lookYawOffset: number,
      lookPitchOffset: number,
      overviewDist: number,
      outPos: THREE.Vector3,
      outLookAt: THREE.Vector3,
    ) => {
      if (!glbAssets) return false;
      return glbAssets.computeVoyageCamera(
        mode,
        lookYawOffset,
        lookPitchOffset,
        overviewDist,
        outPos,
        outLookAt,
      );
    },
    attachCitizenTemplate: (
      modelId: string,
      template: LoadedPedestrianTemplate,
    ) => {
      if (disposed) return;
      cachedCitizenTemplates.set(modelId, template);
      islandLife?.attachTemplate(modelId, template);
    },
    getArrivalSpawnPose: () => ISLAND_ARRIVAL_SPAWN_POSE,
    dispose: () => {
      disposed = true;
      cachedCitizenTemplates.clear();
      islandLife?.dispose();
      islandLife = null;
      kuroshioVisuals?.dispose();
      kuroshioVisuals = null;
      fishingVisuals?.dispose();
      fishingVisuals = null;
      watercraftVisuals?.dispose();
      watercraftVisuals = null;
      playProps?.dispose();
      playProps = null;
      glbAssets?.dispose();
      glbAssets = null;
      structures?.dispose();
      structures = null;
      terrainOcean?.dispose();
      terrainOcean = null;
      texBundle?.dispose();
      texBundle = null;
      root.removeFromParent();
    },
  };
}
