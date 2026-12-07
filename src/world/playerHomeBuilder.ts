import * as THREE from 'three';
import { getGltfLoader } from '../engine/loaders';
import {
  CITY_METRICS,
  type CollisionWorld,
  type WalkableSlopeAxis,
} from './collisionWorld';
import { mergeSimpleGeometries } from './infraGeometry';
import {
  isSharedPbrTexture,
  type SharedPbrTexturePack,
} from './sharedPbrTextures';

export interface HomeMinimapRect {
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
  readonly garageMinX: number;
  readonly garageMaxX: number;
  readonly garageMinZ: number;
  readonly garageMaxZ: number;
  readonly iconX: number;
  readonly iconZ: number;
}

export interface PlayerHomeMetrics {
  readonly lotOrigin: { readonly x: number; readonly y: number; readonly z: number };
  readonly lotBounds: {
    readonly minX: number;
    readonly maxX: number;
    readonly minZ: number;
    readonly maxZ: number;
    readonly baseY: number;
  };
  readonly houseInteriorBounds: {
    readonly minX: number;
    readonly maxX: number;
    readonly minZ: number;
    readonly maxZ: number;
    readonly floorY: number;
    readonly ceilingY: number;
    readonly floor2FY: number;
    readonly ceiling2FY: number;
  };
  readonly houseAtriumBounds: {
    readonly minX: number;
    readonly maxX: number;
    readonly minZ: number;
    readonly maxZ: number;
  };
  readonly garageInteriorBounds: {
    readonly minX: number;
    readonly maxX: number;
    readonly minZ: number;
    readonly maxZ: number;
    readonly floorY: number;
    readonly ceilingY: number;
  };
  readonly garageBayPose: {
    readonly x: number;
    readonly y: number;
    readonly z: number;
    readonly yaw: number;
  };
  readonly garageDrivewayZone: {
    readonly minX: number;
    readonly maxX: number;
    readonly minZ: number;
    readonly maxZ: number;
  };
  readonly garageParkDetectBounds: {
    readonly minX: number;
    readonly maxX: number;
    readonly minZ: number;
    readonly maxZ: number;
  };
  readonly garagePanelPos: { readonly x: number; readonly y: number; readonly z: number };
  readonly garageInteriorPanelPos: { readonly x: number; readonly y: number; readonly z: number };
  readonly garageSafeDismountPose: {
    readonly x: number;
    readonly y: number;
    readonly z: number;
    readonly yaw: number;
  };
  readonly frontDoorCenter: { readonly x: number; readonly y: number; readonly z: number };
  readonly balconyDoorCenter: { readonly x: number; readonly y: number; readonly z: number };
  readonly homeFrontSpawnPose: {
    readonly x: number;
    readonly y: number;
    readonly z: number;
    readonly yaw: number;
  };
  readonly homeDrivewayRoadPose: {
    readonly x: number;
    readonly y: number;
    readonly z: number;
    readonly yaw: number;
  };
  readonly homeBedInteractPos: { readonly x: number; readonly y: number; readonly z: number };
  readonly homeBedSpawnPose: {
    readonly x: number;
    readonly y: number;
    readonly z: number;
    readonly yaw: number;
  };
  readonly minimapRect: HomeMinimapRect;
}

const SW_Y = CITY_METRICS.sidewalkHeight; // 0.12
const LOT_ORIGIN_X = -41.8;
const LOT_ORIGIN_Z = -20.8;

const HOME_GLB_URL = './assets/buildings/player_home_luxury_v2.glb';

// 距離カリング設定（自宅中心から約 28m 以内のみ 1F/2F 内装を表示、遠方走行中は 0 DC）
const HOME_CENTER_WORLD_X = LOT_ORIGIN_X + 2.0; // -39.8
const HOME_CENTER_WORLD_Z = LOT_ORIGIN_Z - 1.1; // -21.9
const INTERIOR_SHOW_DIST_SQ = 28.0 * 28.0;
const INTERIOR_HIDE_DIST_SQ = 30.0 * 30.0;

// ドア・シャッター実測スライド量／巻き上げ上端（GLB ローカル基準）
const ENTRANCE_DOOR_SLIDE_X = 1.48;
const BALCONY_DOOR_SLIDE_X = 2.45;
const SHUTTER_TOP_LOCAL_Y = 2.82;

/**
 * PHASE 5-HOME2: 西ニュータウン住宅区画（lot_nw_milestone）へ配置する
 * 2階建て高級和モダン自宅（player_home_luxury_v2.glb）＆マイガレージの単一基準座標定義。
 * すべての室内1F/2F判定・ガレージ判定・ミニマップ・セーブ復帰・雨宿り判定がこの単一ソースを参照する。
 */
export const PLAYER_HOME_METRICS: PlayerHomeMetrics = {
  lotOrigin: { x: LOT_ORIGIN_X, y: SW_Y, z: LOT_ORIGIN_Z },
  lotBounds: {
    minX: -52.4,
    maxX: -31.2,
    minZ: -29.4,
    maxZ: -12.2,
    baseY: SW_Y,
  },
  houseInteriorBounds: {
    minX: LOT_ORIGIN_X - 4.08, // -45.88
    maxX: LOT_ORIGIN_X + 8.28, // -33.52
    minZ: LOT_ORIGIN_Z - 6.28, // -27.08
    maxZ: LOT_ORIGIN_Z + 4.08, // -16.72
    floorY: SW_Y + 0.32, // 0.44 (1F LDK)
    ceilingY: SW_Y + 3.15, // 3.27 (1F 天井下端)
    floor2FY: SW_Y + 3.42, // 3.54 (2F フロア)
    ceiling2FY: SW_Y + 6.14, // 6.26 (2F 天井下端)
  },
  houseAtriumBounds: {
    minX: LOT_ORIGIN_X + 4.55, // -37.25
    maxX: LOT_ORIGIN_X + 8.28, // -33.52
    minZ: LOT_ORIGIN_Z - 2.18, // -22.98
    maxZ: LOT_ORIGIN_Z + 4.08, // -16.72
  },
  garageInteriorBounds: {
    minX: LOT_ORIGIN_X - 9.74, // -51.54
    maxX: LOT_ORIGIN_X - 4.32, // -46.12
    minZ: LOT_ORIGIN_Z - 4.94, // -25.74
    maxZ: LOT_ORIGIN_Z + 3.86, // -16.94
    floorY: SW_Y + 0.06, // 0.18
    ceilingY: SW_Y + 3.02, // 3.14
  },
  garageBayPose: {
    x: LOT_ORIGIN_X - 7.1, // -48.9
    y: SW_Y + 0.06, // 0.18
    z: LOT_ORIGIN_Z - 0.2, // -21.0
    yaw: 0, // 南向き (+Z) でそのまま西大通りへ発進可能
  },
  garageDrivewayZone: {
    minX: LOT_ORIGIN_X - 10.0, // -51.8
    maxX: LOT_ORIGIN_X - 4.2, // -46.0
    minZ: LOT_ORIGIN_Z - 5.0, // -25.8
    maxZ: LOT_ORIGIN_Z + 8.4, // -12.4
  },
  garageParkDetectBounds: {
    minX: LOT_ORIGIN_X - 9.74, // -51.54
    maxX: LOT_ORIGIN_X - 4.32, // -46.12
    minZ: LOT_ORIGIN_Z - 4.94, // -25.74
    maxZ: LOT_ORIGIN_Z + 4.4, // -16.4
  },
  garagePanelPos: {
    x: LOT_ORIGIN_X - 4.45, // -46.25
    y: SW_Y,
    z: LOT_ORIGIN_Z + 4.15, // -16.65
  },
  garageInteriorPanelPos: {
    x: LOT_ORIGIN_X - 4.45, // -46.25
    y: SW_Y + 0.06,
    z: LOT_ORIGIN_Z - 1.8, // -22.6
  },
  garageSafeDismountPose: {
    x: LOT_ORIGIN_X - 5.1, // -46.9
    y: SW_Y + 0.06, // 0.18
    z: LOT_ORIGIN_Z - 0.4, // -21.2
    yaw: -Math.PI * 0.5,
  },
  frontDoorCenter: {
    x: LOT_ORIGIN_X + 2.5, // -39.3
    y: SW_Y + 0.16, // 0.28
    z: LOT_ORIGIN_Z + 4.2, // -16.6
  },
  balconyDoorCenter: {
    x: LOT_ORIGIN_X - 1.8, // -43.6
    y: SW_Y + 3.42, // 3.54
    z: LOT_ORIGIN_Z + 4.2, // -16.6
  },
  homeFrontSpawnPose: {
    x: LOT_ORIGIN_X + 2.5, // -39.3
    y: SW_Y,
    z: LOT_ORIGIN_Z + 7.2, // -13.6 (玄関ポーチ前アプローチ上)
    yaw: 0, // 南の大通り向き
  },
  homeDrivewayRoadPose: {
    x: LOT_ORIGIN_X - 7.1, // -48.9
    y: 0,
    z: -3.2, // 西大通り北側車線（ガレージ正面）
    yaw: Math.PI, // 北向き（ガレージ方向）
  },
  homeBedInteractPos: {
    x: LOT_ORIGIN_X - 1.6, // -43.4
    y: SW_Y + 3.42, // 3.54 (2F 主寝室ベッド前)
    z: LOT_ORIGIN_Z - 1.45, // -22.25
  },
  homeBedSpawnPose: {
    x: LOT_ORIGIN_X - 1.6, // -43.4
    y: SW_Y + 3.42, // 3.54 (2F 主寝室ベッド前ラグ上)
    z: LOT_ORIGIN_Z - 0.65, // -21.45
    yaw: 0, // 南側バルコニー窓向き
  },
  minimapRect: {
    minX: LOT_ORIGIN_X - 10.0, // -51.8
    maxX: LOT_ORIGIN_X + 8.5, // -33.3
    minZ: LOT_ORIGIN_Z - 6.5, // -27.3
    maxZ: LOT_ORIGIN_Z + 4.3, // -16.5
    garageMinX: LOT_ORIGIN_X - 10.0, // -51.8
    garageMaxX: LOT_ORIGIN_X - 4.2, // -46.0
    garageMinZ: LOT_ORIGIN_Z - 5.2, // -26.0
    garageMaxZ: LOT_ORIGIN_Z + 4.0, // -16.8
    iconX: LOT_ORIGIN_X + 2.0, // -39.8
    iconZ: LOT_ORIGIN_Z - 1.1, // -21.9
  },
};

export function isPositionInsideHomeInterior(x: number, z: number): boolean {
  const b = PLAYER_HOME_METRICS.houseInteriorBounds;
  return x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ;
}

export function isPositionInHomeAtrium(x: number, z: number): boolean {
  const a = PLAYER_HOME_METRICS.houseAtriumBounds;
  return x >= a.minX && x <= a.maxX && z >= a.minZ && z <= a.maxZ;
}

export function isPositionInsideGarageInterior(x: number, z: number): boolean {
  const b = PLAYER_HOME_METRICS.garageInteriorBounds;
  return x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ;
}

export interface PlayerHomeUpdateResult {
  isInsideHome: boolean;
  isInsideGarage: boolean;
  isOnSecondFloor: boolean;
  indoorCeilingY: number;
  isNearBed: boolean;
  isNearGaragePanel: boolean;
  isDoorOpen: boolean;
  isBalconyDoorOpen: boolean;
  isShutterOpen: boolean;
}

export interface PlayerHomeStats {
  drawCallsExterior: number;
  drawCallsInterior1F: number;
  drawCallsInterior2F: number;
  drawCallsTotalNear: number;
  castShadowCount: number;
  colliderCount: number;
  walkableSurfaceCount: number;
  maxTexturePx: number;
  loaded: boolean;
}

export interface PlayerHomeHandle {
  group: THREE.Group;
  update: (
    dt: number,
    playerX: number,
    playerY: number,
    playerZ: number,
    isOnFoot: boolean,
    actorX: number,
    actorZ: number,
    cameraX: number,
    cameraZ: number,
    canOpenGarageShutter: boolean,
    out: PlayerHomeUpdateResult,
  ) => void;
  setNightFactor: (factor: number) => void;
  getWettableMaterials: () => readonly THREE.MeshStandardMaterial[];
  getMinimapRect: () => HomeMinimapRect;
  getStats: () => PlayerHomeStats;
  dispose: () => void;
}

export interface PlayerHomeOptions {
  sharedPbr?: SharedPbrTexturePack;
  onWettableMaterialReady?: (mat: THREE.MeshStandardMaterial) => void;
}

interface TrackedEmissiveMat {
  mat: THREE.MeshStandardMaterial;
  baseIntensity: number;
}

const WETTABLE_MATERIAL_NAMES = new Set<string>([
  'Mat_ExtDark',
  'Mat_ExtWhite',
  'Mat_SlateTile',
  'Mat_WoodDeck',
  'Mat_GarageEpoxy',
]);

const GLASS_MATERIAL_NAMES = new Set<string>([
  'Mat_GlassClear',
  'Mat_GlassRail',
  'Lantern_01_glass',
]);

const EMISSIVE_MATERIAL_NAMES = new Set<string>([
  'Mat_LEDWarm',
  'Mat_LEDCool',
  'Mat_WashiGlow',
]);

function createContactAoTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, size, size);
    const half = size * 0.5;
    const grad = ctx.createRadialGradient(half, half, 6, half, half, half - 2);
    grad.addColorStop(0.0, 'rgba(12, 16, 24, 0.58)');
    grad.addColorStop(0.55, 'rgba(12, 16, 24, 0.30)');
    grad.addColorStop(1.0, 'rgba(12, 16, 24, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * 同一グループ内で同一マテリアルを共有する静的メッシュ（2メッシュ以上）を
 * グループ基準ローカル空間へベイク＆静的結合し、ドローコールを大幅削減する。
 * - 反転鏡像ノード（det < 0）の三角形巻き順を自動反転補正。
 * - 単一メッシュマテリアル・vertexColors 使用マテリアルはそのまま保持して質感劣化ゼロ。
 */
function batchGroupByMaterial(
  group: THREE.Object3D,
  ownedGeos: THREE.BufferGeometry[],
): number {
  group.updateMatrixWorld(true);
  const groupInv = new THREE.Matrix4().copy(group.matrixWorld).invert();
  const relMat = new THREE.Matrix4();

  const meshesByMat = new Map<THREE.Material, THREE.Mesh[]>();

  group.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    if (!obj.geometry || Array.isArray(obj.material)) return;
    const mat = obj.material;
    // vertexColors 使用や特殊属性付きメッシュは安全に単独維持
    const stdMat = mat as THREE.MeshStandardMaterial;
    if (stdMat.vertexColors) return;
    let list = meshesByMat.get(mat);
    if (!list) {
      list = [];
      meshesByMat.set(mat, list);
    }
    list.push(obj);
  });

  for (const [mat, list] of meshesByMat.entries()) {
    if (list.length < 2) continue;

    const preparedGeos: THREE.BufferGeometry[] = [];
    let receiveShadow = false;
    for (let i = 0; i < list.length; i += 1) {
      const m = list[i];
      if (m.receiveShadow) receiveShadow = true;
      const cloned = m.geometry.clone();
      relMat.multiplyMatrices(groupInv, m.matrixWorld);
      cloned.applyMatrix4(relMat);
      if (relMat.determinant() < 0) {
        const idx = cloned.getIndex();
        if (idx) {
          const arr = idx.array;
          for (let j = 0; j + 2 < arr.length; j += 3) {
            const tmp = arr[j + 1];
            (arr as Uint16Array | Uint32Array)[j + 1] = arr[j + 2];
            (arr as Uint16Array | Uint32Array)[j + 2] = tmp;
          }
          idx.needsUpdate = true;
        } else {
          const pos = cloned.getAttribute('position');
          if (pos) {
            for (let j = 0; j + 2 < pos.count; j += 3) {
              const x1 = pos.getX(j + 1);
              const y1 = pos.getY(j + 1);
              const z1 = pos.getZ(j + 1);
              pos.setXYZ(j + 1, pos.getX(j + 2), pos.getY(j + 2), pos.getZ(j + 2));
              pos.setXYZ(j + 2, x1, y1, z1);
            }
            pos.needsUpdate = true;
          }
        }
        cloned.computeVertexNormals();
      }
      preparedGeos.push(cloned);
    }

    const merged = mergeSimpleGeometries(preparedGeos, true);
    ownedGeos.push(merged);
    const mergedMesh = new THREE.Mesh(merged, mat);
    mergedMesh.name = `${group.name}__merged_${mat.name || 'mat'}`;
    mergedMesh.castShadow = false;
    mergedMesh.receiveShadow = receiveShadow;
    mergedMesh.frustumCulled = true;
    group.add(mergedMesh);

    for (let i = 0; i < list.length; i += 1) {
      const orig = list[i];
      orig.parent?.remove(orig);
      orig.geometry.dispose();
    }
  }

  // 結合後の実ドローコール数を集計
  let dc = 0;
  group.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.castShadow = false;
      dc += 1;
    }
  });
  return dc;
}

/**
 * PHASE 5-HOME2b: 静的結合（batchGroupByMaterial）前に GLB 実 Object3D 行列基準で
 * 同一面重なり（Z-fighting）を事前分離する。
 * - 主原因: Home_Interior_1F の Slab_2F_West / Slab_2F_NorthEast（白色 Mat_CeilingInt, Y[3.18, 3.42]）と
 *   Home_Interior_2F の Floor_2F_West / Floor_2F_NE（茶色 Mat_WalnutFloor, Y[3.39, 3.42]）の上面完全一致（0mm）。
 *   → 1F天井下面 (Y=3.180m) を厳密維持したままスラブ上面を Y=3.350m (-70mm) へ縮小し、
 *     2F床下面 (3.390m) と 40mm・2F床上面 (3.420m) と 70mm の安全クリアランスを確保。
 * - 併発箇所監査による予防分離:
 *   - Roof_Main (Y=6.620) vs Wall2F_*_Ext_* (Y=6.620): Roof_Main を +15mm 上げて屋根面の白黒チラつきを防止。
 *   - Kitchen_Sink (Y=1.235) vs Kitchen_Top (Y=1.230): Kitchen_Sink を +6mm 上げて計 11mm 分離。
 *   - Bed_LED_Under (Y=3.438) vs Bed_Base (Y=3.440): Bed_LED_Under を -4mm 下げて計 6mm 分離。
 */
function preventCoplanarZFighting(
  root: THREE.Object3D,
  glbSceneRoot: THREE.Object3D,
): void {
  root.updateMatrixWorld(true);
  const rootInv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const box = new THREE.Box3();
  const localBox = new THREE.Box3();
  const SLAB_TARGET_MAX_Y = 3.35; // 1F天井下面 3.18m 維持、2F床下面 3.39m から 40mm / 上面 3.42m から 70mm 分離

  glbSceneRoot.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const name = obj.name || '';
    const mat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
    const matName = mat?.name || '';

    const isSecondFloorCeilingSlab =
      name === 'Slab_2F_West' ||
      name === 'Slab_2F_NorthEast' ||
      (name.startsWith('Slab_2F') && matName === 'Mat_CeilingInt');

    if (isSecondFloorCeilingSlab) {
      box.setFromObject(obj);
      localBox.copy(box).applyMatrix4(rootInv);
      const minY = localBox.min.y;
      const maxY = localBox.max.y;
      const origH = maxY - minY;
      if (origH > 0.05 && maxY > SLAB_TARGET_MAX_Y + 0.001) {
        const targetH = Math.max(0.04, SLAB_TARGET_MAX_Y - minY);
        const scaleFactor = targetH / origH;
        obj.scale.y *= scaleFactor;
        obj.position.y -= (maxY - SLAB_TARGET_MAX_Y) * 0.5;
        obj.updateMatrixWorld(true);
      }
      return;
    }

    if (name === 'Roof_Main') {
      obj.position.y += 0.015;
      obj.updateMatrixWorld(true);
      return;
    }

    if (name === 'Kitchen_Sink') {
      obj.position.y += 0.006;
      obj.updateMatrixWorld(true);
      return;
    }

    if (name === 'Bed_LED_Under') {
      obj.position.y -= 0.004;
      obj.updateMatrixWorld(true);
    }
  });

  root.updateMatrixWorld(true);
}

/**
 * PHASE 5-HOME2: 2階建て高級和モダン自宅（player_home_luxury_v2.glb）＆マイガレージを構築する。
 *
 * M1 iPad Air (8GB / 60FPS) 最適化仕様:
 * - 全メッシュ・ライトで castShadow = false 強制（リアルタイム影追加 0）
 * - KHR_materials_transmission を完全無効化し、Mat_GlassClear / Mat_GlassRail を安全PBR透過化
 * - 全テクスチャ <= 1024px 確認済み
 * - 階層グループ別（Home_Exterior / Home_Interior_1F / Home_Interior_2F / Garage_Shutter / Doors）の
 *   マテリアル別静的結合により遠方表示時 ~21 DC（Home_Interior_1F/2F は 28m 以遠で visible=false / 0 DC）
 * - 1F/小上がり琉球畳/階段スロープ/2F/バルコニーの全歩行サーフェス＆外壁・手すり・家具 OBB を
 *   root.updateMatrixWorld(true) 後の実 Object3D 変換行列 (localToWorld) から 1mm 精度で登録
 * - 毎フレーム update() 内の新規オブジェクト確保 0・レイキャスト 0
 */
export function buildPlayerHomeAndGarage(
  scene: THREE.Scene,
  collisionWorld: CollisionWorld,
  maxAnisotropy: number,
  options: PlayerHomeOptions = {},
): PlayerHomeHandle {
  const root = new THREE.Group();
  root.name = 'Phase5Home2LuxuryPlayerHome';
  root.position.set(LOT_ORIGIN_X, SW_Y, LOT_ORIGIN_Z);
  scene.add(root);
  root.updateMatrixWorld(true);

  const aniso = Math.min(4, Math.max(1, maxAnisotropy));

  const ownedGeos: THREE.BufferGeometry[] = [];
  const ownedMats: THREE.Material[] = [];
  const ownedTexs: THREE.Texture[] = [];
  const wettableMats: THREE.MeshStandardMaterial[] = [];
  const trackedEmissives: TrackedEmissiveMat[] = [];
  const colliderIds: string[] = [];
  const surfaceIds: string[] = [];

  // 動的ロード後に紐づく GLB 階層グループ参照
  let glbSceneRoot: THREE.Object3D | null = null;
  let interior1FGroup: THREE.Object3D | null = null;
  let interior2FGroup: THREE.Object3D | null = null;
  let entranceDoorGroup: THREE.Object3D | null = null;
  let balconyDoorGroup: THREE.Object3D | null = null;
  let garageShutterGroup: THREE.Object3D | null = null;

  let entDoorBaseX = 0;
  let balDoorBaseX = 0;
  let shutterBaseY = 0;
  let interiorsVisible = true;
  let isDisposed = false;

  // ローカル座標 -> 実 Object3D 行列 (localToWorld) 変換スクラッチ（初期化時のみ使用）
  const localMinScratch = new THREE.Vector3();
  const localMaxScratch = new THREE.Vector3();

  const registerLocalCollider = (
    suffix: string,
    minX: number,
    maxX: number,
    minY: number,
    maxY: number,
    minZ: number,
    maxZ: number,
    vehicleOnly = false,
  ): void => {
    localMinScratch.set(minX, minY, minZ);
    localMaxScratch.set(maxX, maxY, maxZ);
    root.localToWorld(localMinScratch);
    root.localToWorld(localMaxScratch);
    const id = `player_home__${suffix}`;
    const cx = (localMinScratch.x + localMaxScratch.x) * 0.5;
    const cz = (localMinScratch.z + localMaxScratch.z) * 0.5;
    const w = Math.abs(localMaxScratch.x - localMinScratch.x);
    const d = Math.abs(localMaxScratch.z - localMinScratch.z);
    const wMinY = Math.min(localMinScratch.y, localMaxScratch.y);
    const wMaxY = Math.max(localMinScratch.y, localMaxScratch.y);
    collisionWorld.upsertCollider(id, cx, cz, w, d, 0, wMinY, wMaxY, vehicleOnly);
    colliderIds.push(id);
  };

  const registerLocalSurface = (
    suffix: string,
    minX: number,
    maxX: number,
    startLocalY: number,
    minZ: number,
    maxZ: number,
    allowVehicle: boolean,
    slopeAxis: WalkableSlopeAxis = 'none',
    endLocalY = startLocalY,
  ): void => {
    localMinScratch.set(minX, startLocalY, minZ);
    localMaxScratch.set(maxX, endLocalY, maxZ);
    root.localToWorld(localMinScratch);
    root.localToWorld(localMaxScratch);
    const id = `player_home__surf_${suffix}`;
    const cx = (localMinScratch.x + localMaxScratch.x) * 0.5;
    const cz = (localMinScratch.z + localMaxScratch.z) * 0.5;
    const w = Math.abs(localMaxScratch.x - localMinScratch.x);
    const d = Math.abs(localMaxScratch.z - localMinScratch.z);
    collisionWorld.upsertWalkableSurface(
      id,
      cx,
      cz,
      w,
      d,
      0,
      slopeAxis,
      localMinScratch.y,
      localMaxScratch.y,
      allowVehicle,
    );
    surfaceIds.push(id);
  };

  // =========================================================================
  // 1. 歩行サーフェス＆階段スロープ登録（GLB ローカル実測 1mm 精度・非同期ロード前でも即時有効）
  // =========================================================================
  // ガレージ床 (y=0.06) ＋ 歩道 (y=0.00) からの滑らかな車路接続スロープ
  registerLocalSurface('garage_floor', -10.0, -4.2, 0.06, -5.2, 4.5, true);
  // localZ: startY は minZ (z=4.5, y=0.06), endY は maxZ (z=5.6, y=0.00)
  registerLocalSurface('garage_apron_ramp', -9.8, -4.4, 0.06, 4.5, 5.6, true, 'localZ', 0.0);

  // 玄関ポーチ（2段ステップ: y=0.08 -> y=0.16）＆ 玄関たたき (y=0.16)
  registerLocalSurface('porch_step1', 0.4, 4.8, 0.08, 5.18, 6.2, false);
  registerLocalSurface('porch_step2', 0.8, 4.6, 0.16, 4.18, 5.2, false);
  registerLocalSurface('genkan_tataki', 1.1, 4.1, 0.16, 1.7, 4.2, false);

  // 勝手口（ガレージ ⇔ 1F LDK 連絡ステップ）
  registerLocalSurface('garage_side_step', -4.75, -4.22, 0.2, -4.15, -2.85, false);
  registerLocalSurface('garage_side_threshold', -4.32, -4.02, 0.28, -4.1, -2.9, false);

  // 1F LDK フローリング (x∈[-4.05, 8.25], z∈[-6.25, 4.05] から玄関たたき・小上がり琉球畳を除外, y=0.32)
  registerLocalSurface('1f_ldk_west', -4.05, 1.1, 0.32, -6.25, 4.05, false);
  registerLocalSurface('1f_ldk_center', 1.1, 4.82, 0.32, -6.25, 1.7, false);
  registerLocalSurface('1f_ldk_east_mid', 4.82, 8.25, 0.32, -2.72, 1.7, false);
  registerLocalSurface('1f_ldk_east_south', 4.1, 8.25, 0.32, 1.7, 4.05, false);
  registerLocalSurface('1f_ldk_tatami_rim_n', 4.82, 8.25, 0.32, -6.25, -6.15, false);
  registerLocalSurface('1f_ldk_tatami_rim_e', 8.15, 8.25, 0.32, -6.15, -2.72, false);

  // 小上がり琉球畳コーナー (x∈[4.82, 8.15], z∈[-6.15, -2.72], y=0.50: 1F床から +18cm)
  registerLocalSurface('1f_ryukyu_tatami', 4.82, 8.15, 0.5, -6.15, -2.72, false);

  // 歩いて登れる階段スロープ（x∈[6.25, 8.25], 始点 z=3.35 [y=0.32] -> 終点 z=-1.95 [y=3.42]）
  // ※ CollisionWorld の localZ スロープは minZ(-1.95)=startY(3.42), maxZ(+3.35)=endY(0.32)
  registerLocalSurface(
    'stair_slope_1f_to_2f',
    6.25,
    8.25,
    3.42,
    -1.95,
    3.35,
    false,
    'localZ',
    0.32,
  );
  // 階段最上段 (z=-1.95) と 2F 北東床 (z=-2.15) の接続踊り場ブリッジ（段差・隙間ゼロ）
  registerLocalSurface('stair_top_bridge', 6.25, 8.25, 3.42, -2.18, -1.92, false);

  // 2F フロア（吹き抜け開口 x∈[4.6, 8.25], z∈[-2.15, 3.95] を床にしない）
  registerLocalSurface('2f_floor_west', -4.05, 4.55, 3.42, -6.25, 4.05, false);
  registerLocalSurface('2f_floor_ne', 4.55, 8.25, 3.42, -6.25, -2.15, false);

  // 2F 南バルコニー＆バルコニー戸敷居ブリッジ (y=3.42)
  registerLocalSurface('2f_balcony_threshold', -3.22, -0.38, 3.42, 4.02, 4.24, false);
  registerLocalSurface('2f_balcony_deck', -3.95, 0.25, 3.42, 4.2, 5.95, false);

  // =========================================================================
  // 2. 薄い静的 OBB コライダー（外壁・手すり・大型家具・車両進入ガード）
  // =========================================================================
  // --- 2-A. ガレージ外壁・柱・キャビネット ---
  registerLocalCollider('garage_wall_w', -10.02, -9.72, 0, 3.35, -5.22, 4.02);
  registerLocalCollider('garage_wall_n', -10.02, -4.18, 0, 3.35, -5.22, -4.92);
  registerLocalCollider('garage_pillar_l', -10.02, -9.48, 0, 3.05, 3.68, 4.02);
  registerLocalCollider('garage_pillar_r', -4.72, -4.18, 0, 3.05, 3.68, 4.02);
  registerLocalCollider('garage_cabinet', -9.44, -6.36, 0.06, 1.1, -4.94, -4.2);

  // --- 2-B. ガレージ⇔1F仕切り壁（勝手口 z∈[-4.10, -2.90] を除く＋車両ガード） ---
  registerLocalCollider('wall1f_w_north', -4.34, -4.06, 0, 3.42, -6.42, -4.1);
  registerLocalCollider('wall1f_w_south', -4.34, -4.06, 0, 3.42, -2.9, 4.22);
  registerLocalCollider('wall1f_side_door_veh_guard', -4.4, -4.0, 0, 2.3, -4.12, -2.88, true);

  // --- 2-C. 1F 外壁（玄関開口 x∈[1.70, 3.30] を除く）＆ 玄関車両進入ガード＆門柱 ---
  registerLocalCollider('wall1f_n', -4.22, 8.42, 0, 3.42, -6.54, -6.25);
  registerLocalCollider('wall1f_e', 8.25, 8.54, 0, 3.42, -6.42, 4.22);
  registerLocalCollider('wall1f_s_left', -4.22, 1.7, 0, 3.42, 4.05, 4.34);
  registerLocalCollider('wall1f_s_right', 3.3, 8.42, 0, 3.42, 4.05, 4.34);
  registerLocalCollider('porch_vehicle_guard', 0.4, 4.8, 0, 2.4, 4.05, 5.4, true);
  registerLocalCollider('gate_pillar', 4.63, 5.47, 0, 1.58, 6.03, 6.37);

  // --- 2-D. 2F 外壁（バルコニー戸開口 x∈[-3.20, -0.40] を除く） ---
  registerLocalCollider('wall2f_n', -4.22, 8.42, 3.42, 6.62, -6.54, -6.25);
  registerLocalCollider('wall2f_e', 8.25, 8.54, 3.42, 6.62, -6.42, 4.22);
  registerLocalCollider('wall2f_w', -4.34, -4.05, 3.42, 6.62, -6.42, 4.22);
  registerLocalCollider('wall2f_s_left', -4.22, -3.2, 3.42, 6.62, 4.05, 4.34);
  registerLocalCollider('wall2f_s_right', -0.4, 8.42, 3.42, 6.62, 4.05, 4.34);

  // --- 2-E. 2F バルコニー手すり・吹き抜けガラス手すり・階段西側手すり ---
  registerLocalCollider('balcony_rail_s', -4.04, 0.34, 3.42, 4.62, 5.92, 6.06);
  registerLocalCollider('balcony_rail_w', -4.04, -3.92, 3.42, 4.62, 4.18, 6.04);
  registerLocalCollider('balcony_rail_e', 0.22, 0.34, 3.42, 4.62, 4.18, 6.04);
  registerLocalCollider('void_rail_n', 4.54, 6.26, 3.42, 4.55, -2.2, -2.08);
  registerLocalCollider('void_rail_w', 4.52, 4.66, 3.42, 4.55, -2.18, 4.05);
  // 階段手すり3分割（下段・中段・上段でY範囲を階段勾配に一致させ、1F側の通行と階段落下防止を両立）
  registerLocalCollider('stair_rail_lower', 6.2, 6.34, 0.32, 2.55, 1.15, 2.9);
  registerLocalCollider('stair_rail_mid', 6.2, 6.34, 1.35, 3.45, -0.45, 1.15);
  registerLocalCollider('stair_rail_upper', 6.2, 6.34, 2.45, 4.48, -2.12, -0.45);

  // --- 2-F. 1F 大型家具コライダー ---
  registerLocalCollider('furn1f_kitchen_island', -3.45, 0.35, 0.32, 1.25, -4.6, -3.6);
  registerLocalCollider('furn1f_kitchen_cupboard', -3.52, -0.68, 0.32, 1.35, -6.22, -5.62);
  registerLocalCollider('furn1f_kitchen_fridge', -0.57, 0.32, 0.32, 2.26, -6.22, -5.48);
  registerLocalCollider('furn1f_sofa', -2.35, -0.65, 0.32, 1.2, -0.71, 0.01);
  registerLocalCollider('furn1f_coffee_table', -2.17, -0.93, 0.32, 0.78, 0.86, 1.64);
  registerLocalCollider('furn1f_tv_board', -2.8, -0.2, 0.32, 1.94, 3.45, 3.98);
  registerLocalCollider('furn1f_shoe_cabinet', 3.68, 4.08, 0.32, 2.75, 1.95, 3.85);
  registerLocalCollider('furn1f_tatami_table', 5.85, 7.15, 0.5, 0.88, -4.85, -3.9);
  registerLocalCollider('furn1f_plant_sw', -3.82, -3.08, 0.32, 1.27, 2.82, 3.58);
  registerLocalCollider('furn1f_plant_se', 5.15, 5.95, 0.32, 1.77, 2.84, 3.66);

  // --- 2-G. 2F 大型家具コライダー（minY=3.42 のため 1F 移動と完全非干渉） ---
  registerLocalCollider('furn2f_bed', -2.75, -0.45, 3.42, 4.68, -3.94, -1.35);
  registerLocalCollider('furn2f_nightstand_l', -3.43, -2.87, 3.42, 4.28, -3.74, -3.28);
  registerLocalCollider('furn2f_nightstand_r', -0.33, 0.23, 3.42, 4.28, -3.74, -3.28);
  registerLocalCollider('furn2f_desk', 1.55, 3.65, 3.42, 4.78, -5.95, -5.15);
  registerLocalCollider('furn2f_chair', 2.38, 2.83, 3.42, 4.3, -5.04, -4.26);
  registerLocalCollider('furn2f_plant', 0.34, 0.97, 3.42, 4.72, -3.7, -3.07);

  // =========================================================================
  // 3. 建物・ガレージ外周ベイク接地影 AO デカール（1 DC InstancedMesh / castShadow=0）
  // =========================================================================
  const aoTex = createContactAoTexture();
  ownedTexs.push(aoTex);
  const aoMat = new THREE.MeshBasicMaterial({
    map: aoTex,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  ownedMats.push(aoMat);
  const aoGeo = new THREE.PlaneGeometry(1, 1);
  aoGeo.rotateX(-Math.PI * 0.5);
  ownedGeos.push(aoGeo);

  const aoEntries: ReadonlyArray<readonly [number, number, number, number, number]> = [
    // [localX, localY, localZ, width, depth]
    [2.1, 0.008, -1.1, 14.2, 12.0], // 母屋基礎外周 AO
    [-7.1, 0.008, -0.6, 7.2, 10.6], // ガレージ基礎外周 AO
    [2.6, 0.01, 5.2, 5.2, 2.6], // 玄関ポーチ外周 AO
    [5.05, 0.01, 6.2, 1.35, 0.85], // 門柱足元 AO
    [-7.1, 0.068, -0.2, 3.5, 5.4], // ガレージ駐車ベイ中央 AO
  ];
  const aoInst = new THREE.InstancedMesh(aoGeo, aoMat, aoEntries.length);
  aoInst.name = 'HomeLuxuryBakedAoDecals';
  aoInst.castShadow = false;
  aoInst.receiveShadow = false;
  const aoDummy = new THREE.Object3D();
  for (let i = 0; i < aoEntries.length; i += 1) {
    const [ax, ay, az, aw, ad] = aoEntries[i];
    aoDummy.position.set(ax, ay, az);
    aoDummy.rotation.set(0, 0, 0);
    aoDummy.scale.set(aw, 1, ad);
    aoDummy.updateMatrix();
    aoInst.setMatrixAt(i, aoDummy.matrix);
  }
  aoInst.instanceMatrix.needsUpdate = true;
  aoInst.computeBoundingBox();
  aoInst.computeBoundingSphere();
  aoInst.frustumCulled = true;
  root.add(aoInst);

  // =========================================================================
  // 4. 軽量室内暖色 PointLight × 2（1F/2F、castShadow=false、28m 距離カリング連動）
  // =========================================================================
  const interiorLight1F = new THREE.PointLight(0xffdfa8, 0.85, 16, 1.6);
  interiorLight1F.castShadow = false;
  interiorLight1F.position.set(1.8, 2.85, -1.2);
  root.add(interiorLight1F);

  const interiorLight2F = new THREE.PointLight(0xffe3b5, 0.72, 15, 1.6);
  interiorLight2F.castShadow = false;
  interiorLight2F.position.set(0.4, 5.75, -1.8);
  root.add(interiorLight2F);

  // =========================================================================
  // 5. 動的ドア／シャッター OBB コライダー（実 Object3D 行列 localToWorld 連動）
  // =========================================================================
  const DOOR_COLLIDER_ID = 'player_home__front_sliding_door';
  const BALCONY_DOOR_COLLIDER_ID = 'player_home__balcony_sliding_door';
  const SHUTTER_COLLIDER_ID = 'player_home__garage_shutter_door';

  let doorColliderActive = false;
  let balconyDoorColliderActive = false;
  let shutterColliderActive = false;

  let doorOpen01 = 0;
  let balconyDoorOpen01 = 0;
  let shutterOpen01 = 0;
  let currentNightFactor = 0;

  // 動的コライダー座標も root.localToWorld から事前算出キャッシュ（毎フレーム確保ゼロ）
  localMinScratch.set(1.68, 0.16, 4.08);
  localMaxScratch.set(3.32, 2.45, 4.3);
  root.localToWorld(localMinScratch);
  root.localToWorld(localMaxScratch);
  const entDoorColCx = (localMinScratch.x + localMaxScratch.x) * 0.5;
  const entDoorColCz = (localMinScratch.z + localMaxScratch.z) * 0.5;
  const entDoorColW = Math.abs(localMaxScratch.x - localMinScratch.x);
  const entDoorColD = Math.abs(localMaxScratch.z - localMinScratch.z);
  const entDoorColMinY = Math.min(localMinScratch.y, localMaxScratch.y);
  const entDoorColMaxY = Math.max(localMinScratch.y, localMaxScratch.y);

  localMinScratch.set(-3.2, 3.42, 4.1);
  localMaxScratch.set(-0.4, 5.74, 4.3);
  root.localToWorld(localMinScratch);
  root.localToWorld(localMaxScratch);
  const balDoorColCx = (localMinScratch.x + localMaxScratch.x) * 0.5;
  const balDoorColCz = (localMinScratch.z + localMaxScratch.z) * 0.5;
  const balDoorColW = Math.abs(localMaxScratch.x - localMinScratch.x);
  const balDoorColD = Math.abs(localMaxScratch.z - localMinScratch.z);
  const balDoorColMinY = Math.min(localMinScratch.y, localMaxScratch.y);
  const balDoorColMaxY = Math.max(localMinScratch.y, localMaxScratch.y);

  localMinScratch.set(-9.54, 0.06, 3.78);
  localMaxScratch.set(-4.66, 2.85, 4.0);
  root.localToWorld(localMinScratch);
  root.localToWorld(localMaxScratch);
  const shutterColCx = (localMinScratch.x + localMaxScratch.x) * 0.5;
  const shutterColCz = (localMinScratch.z + localMaxScratch.z) * 0.5;
  const shutterColW = Math.abs(localMaxScratch.x - localMinScratch.x);
  const shutterColD = Math.abs(localMaxScratch.z - localMinScratch.z);
  const shutterColMinY = Math.min(localMinScratch.y, localMaxScratch.y);
  const shutterColMaxY = Math.max(localMinScratch.y, localMaxScratch.y);

  const setDoorCollider = (active: boolean): void => {
    if (active === doorColliderActive) return;
    doorColliderActive = active;
    if (active) {
      collisionWorld.upsertCollider(
        DOOR_COLLIDER_ID,
        entDoorColCx,
        entDoorColCz,
        entDoorColW,
        entDoorColD,
        0,
        entDoorColMinY,
        entDoorColMaxY,
      );
    } else {
      collisionWorld.removeCollider(DOOR_COLLIDER_ID);
    }
  };

  const setBalconyDoorCollider = (active: boolean): void => {
    if (active === balconyDoorColliderActive) return;
    balconyDoorColliderActive = active;
    if (active) {
      collisionWorld.upsertCollider(
        BALCONY_DOOR_COLLIDER_ID,
        balDoorColCx,
        balDoorColCz,
        balDoorColW,
        balDoorColD,
        0,
        balDoorColMinY,
        balDoorColMaxY,
      );
    } else {
      collisionWorld.removeCollider(BALCONY_DOOR_COLLIDER_ID);
    }
  };

  const setShutterCollider = (active: boolean): void => {
    if (active === shutterColliderActive) return;
    shutterColliderActive = active;
    if (active) {
      collisionWorld.upsertCollider(
        SHUTTER_COLLIDER_ID,
        shutterColCx,
        shutterColCz,
        shutterColW,
        shutterColD,
        0,
        shutterColMinY,
        shutterColMaxY,
      );
    } else {
      collisionWorld.removeCollider(SHUTTER_COLLIDER_ID);
    }
  };

  setDoorCollider(true);
  setBalconyDoorCollider(true);
  setShutterCollider(true);

  const applyNightFactorToEmissives = (f: number): void => {
    const scale = 0.38 + f * 1.02;
    for (let i = 0; i < trackedEmissives.length; i += 1) {
      const entry = trackedEmissives[i];
      entry.mat.emissiveIntensity = entry.baseIntensity * scale;
    }
    aoMat.opacity = 0.34 - f * 0.1;
  };

  const stats: PlayerHomeStats = {
    drawCallsExterior: 1, // AO のみ（GLB 読込後に更新）
    drawCallsInterior1F: 0,
    drawCallsInterior2F: 0,
    drawCallsTotalNear: 1,
    castShadowCount: 0,
    colliderCount: colliderIds.length + 3,
    walkableSurfaceCount: surfaceIds.length,
    maxTexturePx: 1024,
    loaded: false,
  };

  // =========================================================================
  // 6. player_home_luxury_v2.glb 非同期ロード・サニタイズ・階層別静的バッチ化
  // =========================================================================
  const loader = getGltfLoader();
  loader.load(
    HOME_GLB_URL,
    (gltf) => {
      if (isDisposed) {
        gltf.scene.traverse((obj) => {
          if (obj instanceof THREE.Mesh) {
            obj.geometry?.dispose();
            const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
            for (const m of mats) m?.dispose();
          }
        });
        return;
      }

      glbSceneRoot = gltf.scene;
      glbSceneRoot.name = 'LuxuryJapaneseHomeGLB';
      root.add(glbSceneRoot);
      root.updateMatrixWorld(true);

      const seenMats = new Set<THREE.Material>();
      const seenTexs = new Set<THREE.Texture>();
      let measuredMaxTexPx = 0;

      const registerTex = (tex: THREE.Texture | null | undefined): void => {
        if (!tex) return;
        tex.anisotropy = aniso;
        if (!seenTexs.has(tex)) {
          seenTexs.add(tex);
          ownedTexs.push(tex);
          const img = tex.image as { width?: number; height?: number } | undefined;
          if (img) {
            const w = typeof img.width === 'number' ? img.width : 0;
            const h = typeof img.height === 'number' ? img.height : 0;
            if (w > measuredMaxTexPx) measuredMaxTexPx = w;
            if (h > measuredMaxTexPx) measuredMaxTexPx = h;
          }
        }
      };

      glbSceneRoot.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh)) return;
        obj.castShadow = false;
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        let isGlassOrEmissive = false;

        for (let i = 0; i < mats.length; i += 1) {
          const mat = mats[i];
          if (!mat) continue;
          const matName = mat.name || '';
          if (GLASS_MATERIAL_NAMES.has(matName) || EMISSIVE_MATERIAL_NAMES.has(matName)) {
            isGlassOrEmissive = true;
          }
          if (seenMats.has(mat)) continue;
          seenMats.add(mat);
          ownedMats.push(mat);

          if (mat instanceof THREE.MeshStandardMaterial) {
            registerTex(mat.map);
            registerTex(mat.normalMap);
            registerTex(mat.roughnessMap);
            registerTex(mat.metalnessMap);
            registerTex(mat.emissiveMap);

            // KHR_materials_transmission を完全無効化（WebGL2 全シーン二重パス防止）
            const physMat = mat as THREE.MeshPhysicalMaterial;
            if (typeof physMat.transmission === 'number' && physMat.transmission > 0) {
              physMat.transmission = 0;
              physMat.transmissionMap = null;
              physMat.thickness = 0;
              physMat.ior = 1.5;
              physMat.transparent = true;
              physMat.opacity = Math.min(physMat.opacity, 0.35);
            }

            if (GLASS_MATERIAL_NAMES.has(matName)) {
              // 窓ガラス・吹き抜け手すりガラスは標準 PBR 透過で安全に描画（遠距離 Z-fighting 予防の軽量 polygonOffset 付き）
              mat.transparent = true;
              mat.depthWrite = false;
              mat.side = THREE.DoubleSide;
              mat.roughness = Math.max(0.06, mat.roughness);
              mat.envMapIntensity = 1.05;
              mat.polygonOffset = true;
              mat.polygonOffsetFactor = -1;
              mat.polygonOffsetUnits = -1;
              if (matName === 'Mat_GlassClear') {
                mat.opacity = Math.min(mat.opacity, 0.24);
              } else if (matName === 'Mat_GlassRail') {
                mat.opacity = Math.min(mat.opacity, 0.3);
              }
            } else {
              mat.envMapIntensity = 0.82;
            }

            if (EMISSIVE_MATERIAL_NAMES.has(matName)) {
              const baseIntensity =
                Number.isFinite(mat.emissiveIntensity) && mat.emissiveIntensity > 0
                  ? mat.emissiveIntensity
                  : 1.0;
              trackedEmissives.push({ mat, baseIntensity });
            }

            if (WETTABLE_MATERIAL_NAMES.has(matName)) {
              wettableMats.push(mat);
              options.onWettableMaterialReady?.(mat);
            }

            mat.needsUpdate = true;
          }
        }

        obj.receiveShadow = !isGlassOrEmissive;
      });

      // PHASE 5-HOME2b: 静的結合前に 2F床 vs 1F天井スラブ等の同一面重なり（Z-fighting）を完全分離
      preventCoplanarZFighting(root, glbSceneRoot);

      // 階層グループ取得
      const exteriorGroup = glbSceneRoot.getObjectByName('Home_Exterior') ?? null;
      interior1FGroup = glbSceneRoot.getObjectByName('Home_Interior_1F') ?? null;
      interior2FGroup = glbSceneRoot.getObjectByName('Home_Interior_2F') ?? null;
      entranceDoorGroup = glbSceneRoot.getObjectByName('Door_Entrance_Sliding') ?? null;
      balconyDoorGroup = glbSceneRoot.getObjectByName('Door_Balcony_Sliding') ?? null;
      garageShutterGroup = glbSceneRoot.getObjectByName('Garage_Shutter') ?? null;

      // 各階層グループ内をマテリアル別静的結合してドローコールを大幅削減（607 -> ~67 DC、遠方 ~21 DC）
      let dcExt = 1; // AO InstancedMesh
      let dc1F = 0;
      let dc2F = 0;
      if (exteriorGroup) {
        exteriorGroup.visible = true;
        dcExt += batchGroupByMaterial(exteriorGroup, ownedGeos);
      }
      if (interior1FGroup) {
        dc1F = batchGroupByMaterial(interior1FGroup, ownedGeos);
        interior1FGroup.visible = interiorsVisible;
      }
      if (interior2FGroup) {
        dc2F = batchGroupByMaterial(interior2FGroup, ownedGeos);
        interior2FGroup.visible = interiorsVisible;
      }
      if (entranceDoorGroup) {
        entDoorBaseX = entranceDoorGroup.position.x;
        dcExt += batchGroupByMaterial(entranceDoorGroup, ownedGeos);
        entranceDoorGroup.position.x = entDoorBaseX + ENTRANCE_DOOR_SLIDE_X * doorOpen01;
      }
      if (balconyDoorGroup) {
        balDoorBaseX = balconyDoorGroup.position.x;
        dcExt += batchGroupByMaterial(balconyDoorGroup, ownedGeos);
        balconyDoorGroup.position.x = balDoorBaseX + BALCONY_DOOR_SLIDE_X * balconyDoorOpen01;
      }
      if (garageShutterGroup) {
        shutterBaseY = garageShutterGroup.position.y;
        dcExt += batchGroupByMaterial(garageShutterGroup, ownedGeos);
        const sy = Math.max(0.05, 1 - shutterOpen01 * 0.95);
        garageShutterGroup.scale.y = sy;
        garageShutterGroup.position.y = shutterBaseY + SHUTTER_TOP_LOCAL_Y * (1 - sy);
      }

      // 現在の夜間発光ファクタを即時反映
      applyNightFactorToEmissives(currentNightFactor);

      stats.drawCallsExterior = dcExt;
      stats.drawCallsInterior1F = dc1F;
      stats.drawCallsInterior2F = dc2F;
      stats.drawCallsTotalNear = dcExt + dc1F + dc2F;
      stats.maxTexturePx = measuredMaxTexPx > 0 ? measuredMaxTexPx : 1024;
      stats.loaded = true;
    },
    undefined,
    (err) => {
      console.warn('[PHASE 5-HOME2] Failed to load player_home_luxury_v2.glb:', err);
    },
  );

  return {
    group: root,
    update: (
      dt,
      playerX,
      playerY,
      playerZ,
      isOnFoot,
      actorX,
      actorZ,
      cameraX,
      cameraZ,
      canOpenGarageShutter,
      out,
    ) => {
      const clampedDt = Math.min(dt, 0.05);

      const insideHome = isPositionInsideHomeInterior(playerX, playerZ);
      const isOnSecondFloor = playerY >= SW_Y + 2.3;
      const insideGarage =
        isPositionInsideGarageInterior(actorX, actorZ) &&
        (!isOnFoot || playerY < SW_Y + 2.8);

      // 1. 内装距離カリング（自宅中心から 28m 以内のみ Home_Interior_1F/2F を描画、遠方走行中は 0 DC）
      const actorHomeDx = actorX - HOME_CENTER_WORLD_X;
      const actorHomeDz = actorZ - HOME_CENTER_WORLD_Z;
      const actorDistSq = actorHomeDx * actorHomeDx + actorHomeDz * actorHomeDz;
      const camHomeDx = cameraX - HOME_CENTER_WORLD_X;
      const camHomeDz = cameraZ - HOME_CENTER_WORLD_Z;
      const camDistSq = camHomeDx * camHomeDx + camHomeDz * camHomeDz;
      const minDistSq = actorDistSq < camDistSq ? actorDistSq : camDistSq;

      if (interiorsVisible) {
        if (minDistSq > INTERIOR_HIDE_DIST_SQ) {
          interiorsVisible = false;
        }
      } else if (minDistSq <= INTERIOR_SHOW_DIST_SQ) {
        interiorsVisible = true;
      }

      if (interior1FGroup && interior1FGroup.visible !== interiorsVisible) {
        interior1FGroup.visible = interiorsVisible;
      }
      if (interior2FGroup && interior2FGroup.visible !== interiorsVisible) {
        interior2FGroup.visible = interiorsVisible;
      }
      interiorLight1F.visible = interiorsVisible;
      interiorLight2F.visible = interiorsVisible;
      if (interiorsVisible) {
        interiorLight1F.intensity = 0.65 + currentNightFactor * 1.45;
        interiorLight2F.intensity = 0.55 + currentNightFactor * 1.25;
      }

      // 2. 玄関引戸（Door_Entrance_Sliding）の徒歩接近自動開閉（約 2.6m 以内・1F）
      const doorDx = playerX - PLAYER_HOME_METRICS.frontDoorCenter.x;
      const doorDz = playerZ - PLAYER_HOME_METRICS.frontDoorCenter.z;
      const nearFrontDoor =
        isOnFoot &&
        playerY < SW_Y + 2.1 &&
        doorDx * doorDx + doorDz * doorDz <= 2.6 * 2.6;
      const doorTarget = nearFrontDoor ? 1 : 0;
      const doorAlpha = 1 - Math.exp(-7.5 * clampedDt);
      doorOpen01 += (doorTarget - doorOpen01) * doorAlpha;
      if (Math.abs(doorOpen01 - doorTarget) < 0.004) doorOpen01 = doorTarget;
      if (entranceDoorGroup) {
        entranceDoorGroup.position.x =
          entDoorBaseX + ENTRANCE_DOOR_SLIDE_X * doorOpen01;
      }
      setDoorCollider(doorOpen01 < 0.62);

      // 3. 2F バルコニーガラス戸（Door_Balcony_Sliding）の徒歩接近自動開閉（約 2.6m 以内・2F）
      const balDx = playerX - PLAYER_HOME_METRICS.balconyDoorCenter.x;
      const balDz = playerZ - PLAYER_HOME_METRICS.balconyDoorCenter.z;
      const nearBalconyDoor =
        isOnFoot &&
        playerY >= SW_Y + 2.4 &&
        balDx * balDx + balDz * balDz <= 2.6 * 2.6;
      const balTarget = nearBalconyDoor ? 1 : 0;
      balconyDoorOpen01 += (balTarget - balconyDoorOpen01) * doorAlpha;
      if (Math.abs(balconyDoorOpen01 - balTarget) < 0.004) {
        balconyDoorOpen01 = balTarget;
      }
      if (balconyDoorGroup) {
        balconyDoorGroup.position.x =
          balDoorBaseX + BALCONY_DOOR_SLIDE_X * balconyDoorOpen01;
      }
      setBalconyDoorCollider(balconyDoorOpen01 < 0.62);

      // 4. ガレージシャッター（Garage_Shutter）の自動ロールアップ開閉（大型車ガード維持）
      const shutterDx = actorX - (LOT_ORIGIN_X - 7.1);
      const shutterDz = actorZ - (LOT_ORIGIN_Z + 3.89);
      const inGarageOrApron =
        canOpenGarageShutter &&
        (!isOnFoot || playerY < SW_Y + 2.4) &&
        (insideGarage ||
          (Math.abs(shutterDx) <= 3.6 && shutterDz >= -9.0 && shutterDz <= 5.2));
      const shutterTarget = inGarageOrApron ? 1 : 0;
      const shutterAlpha = 1 - Math.exp(-4.8 * clampedDt);
      shutterOpen01 += (shutterTarget - shutterOpen01) * shutterAlpha;
      if (Math.abs(shutterOpen01 - shutterTarget) < 0.004) {
        shutterOpen01 = shutterTarget;
      }
      if (garageShutterGroup) {
        const sy = Math.max(0.05, 1 - shutterOpen01 * 0.95);
        garageShutterGroup.scale.y = sy;
        garageShutterGroup.position.y = shutterBaseY + SHUTTER_TOP_LOCAL_Y * (1 - sy);
      }
      setShutterCollider(shutterOpen01 < 0.68);

      // 5. 1F / 2F / 吹き抜け / ガレージ対応の室内カメラ天井高算出
      let indoorCeilingY = PLAYER_HOME_METRICS.houseInteriorBounds.ceiling2FY - 0.32;
      if (insideHome) {
        if (isOnSecondFloor || isPositionInHomeAtrium(playerX, playerZ)) {
          indoorCeilingY = PLAYER_HOME_METRICS.houseInteriorBounds.ceiling2FY - 0.32; // ~5.94m
        } else {
          indoorCeilingY = PLAYER_HOME_METRICS.houseInteriorBounds.ceilingY - 0.22; // ~3.05m
        }
      } else if (insideGarage) {
        indoorCeilingY = PLAYER_HOME_METRICS.garageInteriorBounds.ceilingY - 0.24; // ~2.90m
      }

      // 6. 2F 主寝室ベッド近接判定（高さ差 <= 1.2m で 1F からの誤反応を完全防止）
      const bedDx = playerX - PLAYER_HOME_METRICS.homeBedInteractPos.x;
      const bedDz = playerZ - PLAYER_HOME_METRICS.homeBedInteractPos.z;
      const bedDy = Math.abs(playerY - PLAYER_HOME_METRICS.homeBedInteractPos.y);
      const nearBed =
        isOnFoot &&
        insideHome &&
        bedDy <= 1.2 &&
        bedDx * bedDx + bedDz * bedDz <= 2.35 * 2.35;

      // 7. ガレージ操作パネル近接判定（1F/地上のみ）
      const extPanelDx = playerX - PLAYER_HOME_METRICS.garagePanelPos.x;
      const extPanelDz = playerZ - PLAYER_HOME_METRICS.garagePanelPos.z;
      const intPanelDx = playerX - PLAYER_HOME_METRICS.garageInteriorPanelPos.x;
      const intPanelDz = playerZ - PLAYER_HOME_METRICS.garageInteriorPanelPos.z;
      const nearGaragePanel =
        isOnFoot &&
        playerY < SW_Y + 2.0 &&
        (insideGarage ||
          extPanelDx * extPanelDx + extPanelDz * extPanelDz <= 2.5 * 2.5 ||
          intPanelDx * intPanelDx + intPanelDz * intPanelDz <= 2.5 * 2.5);

      out.isInsideHome = insideHome;
      out.isInsideGarage = insideGarage;
      out.isOnSecondFloor = isOnSecondFloor;
      out.indoorCeilingY = indoorCeilingY;
      out.isNearBed = nearBed;
      out.isNearGaragePanel = nearGaragePanel;
      out.isDoorOpen = doorOpen01 >= 0.62;
      out.isBalconyDoorOpen = balconyDoorOpen01 >= 0.62;
      out.isShutterOpen = shutterOpen01 >= 0.68;
    },
    setNightFactor: (factor) => {
      const f = Math.max(0, Math.min(1, factor));
      if (Math.abs(f - currentNightFactor) < 0.005) return;
      currentNightFactor = f;
      applyNightFactorToEmissives(f);
    },
    getWettableMaterials: () => wettableMats,
    getMinimapRect: () => PLAYER_HOME_METRICS.minimapRect,
    getStats: () => stats,
    dispose: () => {
      isDisposed = true;
      scene.remove(root);
      collisionWorld.removeCollider(DOOR_COLLIDER_ID);
      collisionWorld.removeCollider(BALCONY_DOOR_COLLIDER_ID);
      collisionWorld.removeCollider(SHUTTER_COLLIDER_ID);
      for (const id of colliderIds) {
        collisionWorld.removeCollider(id);
      }
      for (const id of surfaceIds) {
        collisionWorld.removeWalkableSurface(id);
      }
      if (glbSceneRoot) {
        glbSceneRoot.traverse((obj) => {
          if (obj instanceof THREE.Mesh) {
            obj.geometry?.dispose();
          }
        });
      }
      for (const g of ownedGeos) g.dispose();
      for (const m of ownedMats) m.dispose();
      for (const t of ownedTexs) {
        if (!isSharedPbrTexture(t)) t.dispose();
      }
    },
  };
}
