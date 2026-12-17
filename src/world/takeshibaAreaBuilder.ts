import * as THREE from 'three';
import { getGltfLoader } from '../engine/loaders';
import { CollisionWorld, type WorldBounds } from './collisionWorld';
import {
  isSharedPbrTexture,
  type SharedPbrTexturePack,
} from './sharedPbrTextures';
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

function resolveTakeshibaAssetUrl(relativePath: string): string {
  const base =
    typeof import.meta !== 'undefined' &&
    import.meta.env &&
    typeof import.meta.env.BASE_URL === 'string' &&
    import.meta.env.BASE_URL.length > 0
      ? import.meta.env.BASE_URL
      : './';
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  const normalizedPath = relativePath.replace(/^\/+/, '');
  return `${normalizedBase}${normalizedPath}`;
}

export const TAKESHIBA_DISTRICT_GLB_URL = resolveTakeshibaAssetUrl(
  'assets/takeshiba/takeshiba_district_lite.glb',
);

export const TAKESHIBA_ROOT_NAME = 'TakeshibaDistrictRoot';

/**
 * PHASE 6-TRAIN1a: 竹芝エリアの安全な歩行可能範囲（海・外周落下を完全防止）。
 * 元 GLB 範囲 [-95, +95] のうち、東側 (+X) の海面・護岸ドロップ (Material_1.030) 手前までを開放。
 */
export const TAKESHIBA_WORLD_BOUNDS: WorldBounds = {
  minX: -84,
  maxX: 72,
  minZ: -84,
  maxZ: 88,
};

export interface TakeshibaBuildingRect {
  readonly id: string;
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
  readonly maxY: number;
  readonly kind: 'hero' | 'bg';
}

/**
 * assets_staging/takeshiba_district_colliders.json の実測値に基づく建物 OBB 定義。
 * ※ 街路全体を包む統合エンベロープ (Buildings_000_Mesh_0_bldg_04) は除外し、
 *    実在する高層棟・中層棟ごとに独立コライダーを設定して街路探索を開放する。
 */
export const TAKESHIBA_BUILDING_COLLIDERS: readonly TakeshibaBuildingRect[] = [
  {
    id: 'takeshiba_hero_03_shibaura_office',
    minX: -24.6,
    maxX: 1.4,
    minZ: -10.7,
    maxZ: 25.7,
    maxY: 22.12,
    kind: 'hero',
  },
  {
    id: 'takeshiba_hero_04_harbor_residence',
    minX: -3.0,
    maxX: 23.0,
    minZ: 4.95,
    maxZ: 41.45,
    maxY: 24.12,
    kind: 'hero',
  },
  {
    id: 'takeshiba_hero_05_minato_commercial',
    minX: 20.9,
    maxX: 60.9,
    minZ: -41.75,
    maxZ: -12.85,
    maxY: 19.12,
    kind: 'hero',
  },
  {
    id: 'takeshiba_bg_01_se_block',
    minX: 41.0,
    maxX: 59.4,
    minZ: 29.7,
    maxZ: 62.55,
    maxY: 12.35,
    kind: 'bg',
  },
  {
    id: 'takeshiba_bg_02_ne_block',
    minX: 13.85,
    maxX: 38.25,
    minZ: -71.58,
    maxZ: -44.42,
    maxY: 18.17,
    kind: 'bg',
  },
  {
    id: 'takeshiba_bg_03_sw_tower',
    minX: -46.0,
    maxX: -38.8,
    minZ: 58.35,
    maxZ: 65.84,
    maxY: 20.6,
    kind: 'bg',
  },
  {
    id: 'takeshiba_bg_04_east_tower',
    minX: 60.5,
    maxX: 78.1,
    minZ: -39.4,
    maxZ: -14.7,
    maxY: 98.0,
    kind: 'bg',
  },
];

/** 東側海面・護岸ドロップ箇所（Material_1.030 実測）への転落防止ガード */
const TAKESHIBA_SEAWALL_GUARDS: ReadonlyArray<{
  readonly id: string;
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
}> = [
  // 北東湾岸ドロップ（Z∈[-95, -72], X >= 55.5）
  { id: 'takeshiba_seawall_ne', minX: 55.5, maxX: 95.0, minZ: -95.0, maxZ: -72.0 },
  // 南東湾岸ドロップ（Z∈[48, 95], X >= 57.5）
  { id: 'takeshiba_seawall_se', minX: 57.5, maxX: 95.0, minZ: 48.0, maxZ: 95.0 },
];

export interface TakeshibaAreaHandle {
  readonly root: THREE.Group;
  readonly collisionWorld: CollisionWorld;
  readonly isLoaded: () => boolean;
  readonly isLoading: () => boolean;
  readonly ensureLoaded: () => Promise<void>;
  readonly setActive: (active: boolean) => void;
  readonly setNightFactor: (factor: number) => void;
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

const HEIGHTFIELD_MIN = -95;
const HEIGHTFIELD_MAX = 95;
const HEIGHTFIELD_CELLS = 96; // 2m 解像度 (約 36KB RAM・毎フレーム O(1) ルックアップ)
const HEIGHTFIELD_STEP =
  (HEIGHTFIELD_MAX - HEIGHTFIELD_MIN) / HEIGHTFIELD_CELLS;
const DEFAULT_SAFE_GROUND_Y = 0.06;

const NON_GROUND_MATERIAL_HINTS = [
  'bark',
  'leaves',
  'weed',
  'material_1.030',
];

function isGroundSupportMaterial(matName: string): boolean {
  const lower = matName.toLowerCase();
  for (let i = 0; i < NON_GROUND_MATERIAL_HINTS.length; i += 1) {
    if (lower.includes(NON_GROUND_MATERIAL_HINTS[i])) {
      return false;
    }
  }
  return true;
}

/**
 * ロード時 1 回だけ TAKESHIBA_ROADS_GROUND の上向き三角形から 2D ハイトフィールドをベイクする。
 * 毎フレームの重い Mesh Raycaster を一切使わず、O(1) かつゼロアロケーションで路面・歩道・微段差へ接地させる。
 */
function bakeTakeshibaHeightfield(districtRoot: THREE.Object3D): Float32Array {
  const grid = new Float32Array(HEIGHTFIELD_CELLS * HEIGHTFIELD_CELLS);
  grid.fill(Number.NEGATIVE_INFINITY);

  const vA = new THREE.Vector3();
  const vB = new THREE.Vector3();
  const vC = new THREE.Vector3();
  const e1 = new THREE.Vector3();
  const e2 = new THREE.Vector3();
  const norm = new THREE.Vector3();

  districtRoot.updateMatrixWorld(true);

  districtRoot.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const objName = obj.name.toLowerCase();
    const parentName = obj.parent?.name.toLowerCase() ?? '';
    const isGroundNode =
      objName.includes('roads_ground') ||
      objName.includes('cube.698') ||
      parentName.includes('roads_ground');
    if (!isGroundNode) return;

    const geom = obj.geometry;
    const posAttr = geom.getAttribute('position');
    if (!posAttr) return;

    const index = geom.getIndex();
    const groups =
      geom.groups && geom.groups.length > 0
        ? geom.groups
        : [
            {
              start: 0,
              count: index ? index.count : posAttr.count,
              materialIndex: 0,
            },
          ];
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    const matWorld = obj.matrixWorld;

    for (let gi = 0; gi < groups.length; gi += 1) {
      const grp = groups[gi];
      const m = mats[grp.materialIndex ?? 0];
      if (m && !isGroundSupportMaterial(m.name || '')) continue;

      const end = grp.start + grp.count;
      for (let i = grp.start; i + 2 < end; i += 3) {
        const i0 = index ? index.getX(i) : i;
        const i1 = index ? index.getX(i + 1) : i + 1;
        const i2 = index ? index.getX(i + 2) : i + 2;

        vA.fromBufferAttribute(posAttr, i0).applyMatrix4(matWorld);
        vB.fromBufferAttribute(posAttr, i1).applyMatrix4(matWorld);
        vC.fromBufferAttribute(posAttr, i2).applyMatrix4(matWorld);

        e1.subVectors(vB, vA);
        e2.subVectors(vC, vA);
        norm.crossVectors(e1, e2);
        const len = norm.length();
        if (len < 1e-5) continue;
        if (Math.abs(norm.y) / len < 0.72) continue;

        const triMaxY = Math.max(vA.y, vB.y, vC.y);
        const triMinY = Math.min(vA.y, vB.y, vC.y);
        // 地下基礎・水面ドロップ・高架屋根を除外し、歩行可能な地上レベル [-0.25, +1.35] のみ抽出
        if (triMaxY < -0.25 || triMinY > 1.35) continue;

        const minX = Math.min(vA.x, vB.x, vC.x);
        const maxX = Math.max(vA.x, vB.x, vC.x);
        const minZ = Math.min(vA.z, vB.z, vC.z);
        const maxZ = Math.max(vA.z, vB.z, vC.z);

        const ix0 = Math.max(
          0,
          Math.floor((minX - HEIGHTFIELD_MIN) / HEIGHTFIELD_STEP),
        );
        const ix1 = Math.min(
          HEIGHTFIELD_CELLS - 1,
          Math.floor((maxX - HEIGHTFIELD_MIN) / HEIGHTFIELD_STEP),
        );
        const iz0 = Math.max(
          0,
          Math.floor((minZ - HEIGHTFIELD_MIN) / HEIGHTFIELD_STEP),
        );
        const iz1 = Math.min(
          HEIGHTFIELD_CELLS - 1,
          Math.floor((maxZ - HEIGHTFIELD_MIN) / HEIGHTFIELD_STEP),
        );

        const v0x = vC.x - vA.x;
        const v0z = vC.z - vA.z;
        const v1x = vB.x - vA.x;
        const v1z = vB.z - vA.z;
        const denom = v0x * v1z - v1x * v0z;
        if (Math.abs(denom) < 1e-6) continue;
        const invDenom = 1 / denom;

        for (let iz = iz0; iz <= iz1; iz += 1) {
          const cz = HEIGHTFIELD_MIN + (iz + 0.5) * HEIGHTFIELD_STEP;
          for (let ix = ix0; ix <= ix1; ix += 1) {
            const cx = HEIGHTFIELD_MIN + (ix + 0.5) * HEIGHTFIELD_STEP;
            const v2x = cx - vA.x;
            const v2z = cz - vA.z;
            const u = (v2x * v1z - v1x * v2z) * invDenom;
            const v = (v0x * v2z - v2x * v0z) * invDenom;
            if (u >= -0.04 && v >= -0.04 && u + v <= 1.04) {
              const y = vA.y + u * (vC.y - vA.y) + v * (vB.y - vA.y);
              if (y >= -0.2 && y <= 1.35) {
                const idx = iz * HEIGHTFIELD_CELLS + ix;
                if (y > grid[idx]) {
                  grid[idx] = y;
                }
              }
            }
          }
        }
      }
    }
  });

  // 未充填セルを安全な地上高さへ正規化（落下を構造上 0% にする）
  for (let i = 0; i < grid.length; i += 1) {
    if (!Number.isFinite(grid[i]) || grid[i] < 0.04) {
      grid[i] = DEFAULT_SAFE_GROUND_Y;
    }
  }
  return grid;
}

function sampleHeightfieldBilinear(
  grid: Float32Array,
  x: number,
  z: number,
): number {
  const fx = (x - HEIGHTFIELD_MIN) / HEIGHTFIELD_STEP - 0.5;
  const fz = (z - HEIGHTFIELD_MIN) / HEIGHTFIELD_STEP - 0.5;
  const ix0 = Math.max(0, Math.min(HEIGHTFIELD_CELLS - 1, Math.floor(fx)));
  const iz0 = Math.max(0, Math.min(HEIGHTFIELD_CELLS - 1, Math.floor(fz)));
  const ix1 = Math.min(HEIGHTFIELD_CELLS - 1, ix0 + 1);
  const iz1 = Math.min(HEIGHTFIELD_CELLS - 1, iz0 + 1);
  const tx = Math.max(0, Math.min(1, fx - ix0));
  const tz = Math.max(0, Math.min(1, fz - iz0));

  const h00 = grid[iz0 * HEIGHTFIELD_CELLS + ix0];
  const h10 = grid[iz0 * HEIGHTFIELD_CELLS + ix1];
  const h01 = grid[iz1 * HEIGHTFIELD_CELLS + ix0];
  const h11 = grid[iz1 * HEIGHTFIELD_CELLS + ix1];

  const h0 = h00 + (h10 - h00) * tx;
  const h1 = h01 + (h11 - h01) * tx;
  return h0 + (h1 - h0) * tz;
}

/**
 * PHASE 6-TRAIN1a: 竹芝エリア（takeshiba_district_lite.glb）の遅延ロード・隔離ワールド管理。
 * - ゲーム起動時は GLB を一切ロードしない（初回乗車時に ensureLoaded() で 1 回だけ遅延ロード）。
 * - 独立した CollisionWorld（useCitySidewalkProfile = false）と表示ルートを持ち、
 *   竹芝滞在中は既存市街地の描画・更新・衝突を完全停止して iPad Air 60FPS を維持する。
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

  // 竹芝エリア専用 CollisionWorld（市街地歩道プロファイル無効・完全独立 OBB 空間）
  const collisionWorld = new CollisionWorld(90, TAKESHIBA_WORLD_BOUNDS, false);

  // 初期フォールバック地面高さ（GLB 遅延ロード完了後は 2D ハイトフィールドへ自動差し替え）
  let heightfield: Float32Array | null = null;
  collisionWorld.addGroundHeightProvider((x, z) => {
    if (heightfield) {
      return sampleHeightfieldBilinear(heightfield, x, z);
    }
    return DEFAULT_SAFE_GROUND_Y;
  });

  // 建物コライダー（7棟）＋東側海面ドロップ防止ガード（2区間）を登録
  for (const b of TAKESHIBA_BUILDING_COLLIDERS) {
    collisionWorld.upsertCollider(
      b.id,
      (b.minX + b.maxX) * 0.5,
      (b.minZ + b.maxZ) * 0.5,
      b.maxX - b.minX,
      b.maxZ - b.minZ,
      0,
      0,
      b.maxY,
      false,
    );
  }
  for (const g of TAKESHIBA_SEAWALL_GUARDS) {
    collisionWorld.upsertCollider(
      g.id,
      (g.minX + g.maxX) * 0.5,
      (g.minZ + g.maxZ) * 0.5,
      g.maxX - g.minX,
      g.maxZ - g.minZ,
      0,
      -5,
      3.5,
      false,
    );
  }

  // 東京湾の軽量海面バックドロップ（1 DC・castShadow=false・外周の空洞を自然に隠す）
  const ownedGeos: THREE.BufferGeometry[] = [];
  const ownedMats: THREE.Material[] = [];
  const bayWaterGeo = new THREE.PlaneGeometry(920, 920);
  bayWaterGeo.rotateX(-Math.PI / 2);
  ownedGeos.push(bayWaterGeo);
  const bayWaterMat = new THREE.MeshStandardMaterial({
    color: 0x1e4e6e,
    roughness: 0.24,
    metalness: 0.14,
    envMapIntensity: 0.92,
  });
  ownedMats.push(bayWaterMat);
  const bayWaterMesh = new THREE.Mesh(bayWaterGeo, bayWaterMat);
  bayWaterMesh.name = 'TakeshibaBayWater';
  bayWaterMesh.position.set(140, -1.25, 0);
  bayWaterMesh.castShadow = false;
  bayWaterMesh.receiveShadow = false;
  root.add(bayWaterMesh);

  let returnStation: TrainStationHandle | null = null;
  let districtModel: THREE.Group | null = null;
  let loaded = false;
  let loading = false;
  let loadPromise: Promise<void> | null = null;
  let isDisposed = false;
  let currentNightFactor = 0;

  const nightGlowMaterials: THREE.MeshStandardMaterial[] = [];
  const NIGHT_WINDOW_COLOR = new THREE.Color(0xfff1d2);
  const UNLIT = new THREE.Color(0x000000);

  // 竹芝側インタラクト・スポーン・ミニマップ座標の軽量事前計算（起動時に3D駅/GLBは生成しない）
  const stationLayout = computeTrainStationLayout(TAKESHIBA_TRAIN_STATION_SPEC);

  // 帰還用の竹芝駅（初回竹芝遷移時に既存ロード済み station_only_lite.glb / train_car_lite.glb テンプレートを共有再利用）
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

  const applyNightFactor = (factor: number): void => {
    currentNightFactor = Math.max(0, Math.min(1, factor));
    returnStation?.setNightFactor(currentNightFactor);
    // 海面の夜間トーン調整
    bayWaterMat.color.setRGB(
      0.118 - currentNightFactor * 0.078,
      0.306 - currentNightFactor * 0.196,
      0.431 - currentNightFactor * 0.26,
    );
    // 竹芝ビルの窓ガラスに控えめな夜間明かり（共有窓マスクを使用・外壁全体の発光は禁止）
    const glow = currentNightFactor * 0.65;
    for (let i = 0; i < nightGlowMaterials.length; i += 1) {
      const m = nightGlowMaterials[i];
      if (glow > 0.01) {
        m.emissive.copy(NIGHT_WINDOW_COLOR);
        m.emissiveIntensity = glow;
      } else {
        m.emissive.copy(UNLIT);
        m.emissiveIntensity = 0;
      }
    }
  };

  const ensureLoaded = (): Promise<void> => {
    ensureReturnStation();
    if (loaded) return Promise.resolve();
    if (loadPromise) return loadPromise;
    loading = true;
    const aniso = Math.min(4, Math.max(1, maxAnisotropy));

    loadPromise = getGltfLoader()
      .loadAsync(TAKESHIBA_DISTRICT_GLB_URL)
      .then((gltf) => {
        if (isDisposed) {
          disposeGlbTree(gltf.scene);
          return;
        }
        const model = gltf.scene;
        model.name = 'TakeshibaDistrictGlb';
        const seenMats = new Set<THREE.Material>();

        model.traverse((obj) => {
          if (!(obj instanceof THREE.Mesh)) return;
          obj.castShadow = false;
          obj.receiveShadow = true;
          obj.frustumCulled = true;

          const mats = Array.isArray(obj.material)
            ? obj.material
            : [obj.material];
          for (let i = 0; i < mats.length; i += 1) {
            const m = mats[i];
            if (!m || seenMats.has(m)) continue;
            seenMats.add(m);
            if (m instanceof THREE.MeshPhysicalMaterial && m.transmission > 0) {
              m.transmission = 0;
              m.transparent = true;
              m.opacity = Math.min(m.opacity, 0.45);
            }
            if (
              m instanceof THREE.MeshStandardMaterial ||
              m instanceof THREE.MeshPhysicalMaterial
            ) {
              m.envMapIntensity = Math.min(m.envMapIntensity ?? 1.0, 0.82);
              if (m.map) m.map.anisotropy = aniso;
              if (m.normalMap) m.normalMap.anisotropy = aniso;
              if (m.roughnessMap) m.roughnessMap.anisotropy = aniso;

              const lname = (m.name || '').toLowerCase();
              // 窓ガラス系マテリアルのみ夜間控えめ発光（外壁全体は発光させない）
              if (
                (lname.includes('glass') || lname.includes('window')) &&
                !m.emissiveMap
              ) {
                if (options.sharedPbr?.buildingWindowEmissiveMap) {
                  m.emissiveMap = options.sharedPbr.buildingWindowEmissiveMap;
                }
                nightGlowMaterials.push(m);
              }
              m.needsUpdate = true;
            }
          }
        });

        root.add(model);
        districtModel = model;
        heightfield = bakeTakeshibaHeightfield(model);
        loaded = true;
        loading = false;
        applyNightFactor(currentNightFactor);
      })
      .catch((err) => {
        loading = false;
        loadPromise = null;
        throw err;
      });

    return loadPromise;
  };

  return {
    root,
    collisionWorld,
    isLoaded: () => loaded,
    isLoading: () => loading,
    ensureLoaded,
    setActive: (active: boolean) => {
      if (active) {
        ensureReturnStation();
      }
      root.visible = active;
    },
    setNightFactor: applyNightFactor,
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
      ensureReturnStation().triggerArrivalStop();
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
      returnStation?.dispose();
      returnStation = null;
      if (districtModel) {
        districtModel.removeFromParent();
        disposeGlbTree(districtModel);
        districtModel = null;
      }
      for (const g of ownedGeos) g.dispose();
      for (const m of ownedMats) m.dispose();
      root.removeFromParent();
    },
  };
}

function disposeGlbTree(root: THREE.Object3D): void {
  const seenGeos = new Set<THREE.BufferGeometry>();
  const seenMats = new Set<THREE.Material>();
  const seenTexs = new Set<THREE.Texture>();
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    if (obj.geometry && !seenGeos.has(obj.geometry)) {
      seenGeos.add(obj.geometry);
      obj.geometry.dispose();
    }
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const m of mats) {
      if (!m || seenMats.has(m)) continue;
      seenMats.add(m);
      const std = m as THREE.MeshStandardMaterial;
      const texList = [
        std.map,
        std.normalMap,
        std.roughnessMap,
        std.metalnessMap,
        std.emissiveMap,
        std.aoMap,
      ];
      for (const t of texList) {
        if (t && !seenTexs.has(t) && !isSharedPbrTexture(t)) {
          seenTexs.add(t);
          t.dispose();
        }
      }
      m.dispose();
    }
  });
}
