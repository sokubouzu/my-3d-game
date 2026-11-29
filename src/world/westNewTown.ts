import * as THREE from 'three';
import { getGltfLoader } from '../engine/loaders';
import { CITY_METRICS, type CollisionWorld } from './collisionWorld';
import {
  isSharedPbrTexture,
  type SharedPbrTexturePack,
} from './sharedPbrTextures';
import { createRadialGlowTexture } from './streetLights';

export interface WestNewTownMinimapRect {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  height: number;
}

export interface WestNewTownOptions {
  sharedPbr?: SharedPbrTexturePack;
  onRoadMaterialReady?: (mat: THREE.MeshStandardMaterial) => void;
  onVehicleObjectReady?: (obj: THREE.Object3D) => void;
  onLoaded?: (summary: {
    buildingColliders: number;
    propColliders: number;
    totalColliders: number;
  }) => void;
}

export interface WestNewTownHandle {
  group: THREE.Group;
  setNightFactor: (factor: number) => void;
  getMinimapBuildings: () => readonly WestNewTownMinimapRect[];
  getBuildingColliderCount: () => number;
  getTotalColliderCount: () => number;
  isLoaded: () => boolean;
  dispose: () => void;
}

interface TrackedEmissive {
  mat: THREE.MeshStandardMaterial;
  baseColor: THREE.Color;
  dayIntensity: number;
  nightIntensity: number;
}

interface ExtractedBuildingRect {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  maxY: number;
  isFenceOnly: boolean;
}

interface HeightGrid {
  minX: number;
  minZ: number;
  cellSize: number;
  cols: number;
  rows: number;
  heights: Float32Array;
}

const WEST_NEW_TOWN_GLB_URL =
  './assets/buildings/optimized/ccity_building_set_1_opt.glb';

const UNLIT_COLOR = new THREE.Color(0x000000);
const WARM_GLOW_COLOR = new THREE.Color(0xffe8c2);
const NEON_GLOW_COLOR = new THREE.Color(0xfff1dc);
const LAMP_GLOW_COLOR = new THREE.Color(0xfff2c6);
const RED_SIGNAL_COLOR = new THREE.Color(0xff1c1c);
const GREEN_SIGNAL_COLOR = new THREE.Color(0x14ff45);
const REFLECTOR_EMISSIVE = new THREE.Color(0xffb830);

const ENCLOSED_BUILDING_MATERIALS = new Set([
  'paramount',
  'fillerbuildings1',
  'clinic',
  'lmprojects',
  'laundrymat',
  'fishfactory',
  'pawnshop',
]);

const OPEN_STRUCTURE_MATERIALS = new Set(['basketball']);

/**
 * PHASE 5-G3a: 西側「新都心・商業エリア」(ccity_building_set_1_opt.glb) 等身大拡張モジュール。
 *
 * 設計ポイント:
 * - 既存外周西T字交差点 (-134, 0) から西へ直進延伸する接続道路（X: -142 -> -166.5）を敷設し、
 *   新都心メイン大通り（幅15m, Z∈[-7.5, +7.5], Y=0）へ段差・隙間ゼロでシームレス接続。
 * - 事前最適化済み GLB (テクスチャ<=512px / VRAM ~13MB / EXT_mesh_gpu_instancing事前展開 / cm->m正規化)
 *   を読み込み、INSTGROUP_* を THREE.InstancedMesh へ自動統合、castShadow = false を徹底して
 *   M1 iPad Air (8GB) 60FPS を維持。
 * - 道路・地面ノード (RoadsGround) と建物ノード (Paramount / Clinic / LMProjects 等) を明確に分離し、
 *   道路面は 2m 解像度の地面高さマップ（車道 Y=0 / 歩道 Y=0.20）と雨天濡れ質感へ連動、
 *   建物部分のみ 1m グリッド壁面ラスタライズ＋外部フラッドフィル＋極大矩形分解で軽量 AABB コライダー＆
 *   カメラ遮蔽＆ミニマップ建物輪郭を自動生成（道路・歩道に透明壁ゼロ）。
 * - *GLOW 系マテリアルと大通り街灯ライトプールを昼夜切替 (setNightFactor) へ自然連動。
 */
export function buildWestNewTown(
  scene: THREE.Scene,
  collisionWorld: CollisionWorld,
  asphaltMaterial: THREE.MeshStandardMaterial,
  pavementMaterial: THREE.MeshStandardMaterial,
  maxAnisotropy: number,
  options: WestNewTownOptions = {},
): WestNewTownHandle {
  const root = new THREE.Group();
  root.name = 'Phase5G3aWestNewTown';
  scene.add(root);

  const metrics = CITY_METRICS.westNewTown;
  const aniso = Math.min(4, Math.max(1, maxAnisotropy));

  let isDisposed = false;
  let loaded = false;
  let currentNightFactor = 0;
  let buildingColliderCount = 0;
  let groundHeightGrid: HeightGrid | null = null;

  const colliderIds: string[] = [];
  const ownedGeometries: THREE.BufferGeometry[] = [];
  const ownedMaterials: THREE.Material[] = [];
  const ownedTextures: THREE.Texture[] = [];
  const ownedInstancedMeshes: THREE.InstancedMesh[] = [];
  const loadedRoots: THREE.Object3D[] = [];
  const trackedEmissives: TrackedEmissive[] = [];
  const trackedMatSet = new Set<THREE.Material>();
  const minimapBuildings: WestNewTownMinimapRect[] = [];

  // 夜間のみ表示する街灯ライトプール・ハロー群
  const nightOnlyObjects: THREE.Object3D[] = [];
  const nightOpacityMats: Array<{ mat: THREE.Material; maxOpacity: number }> = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    ownedGeometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    ownedMaterials.push(m);
    return m;
  };
  const trackTex = <T extends THREE.Texture>(t: T): T => {
    ownedTextures.push(t);
    return t;
  };

  const registerCollider = (
    id: string,
    cx: number,
    cz: number,
    width: number,
    depth: number,
    rotationY: number,
    minY: number,
    maxY: number,
  ): void => {
    collisionWorld.upsertCollider(
      id,
      cx,
      cz,
      width,
      depth,
      rotationY,
      minY,
      maxY,
    );
    colliderIds.push(id);
  };

  const applyEmissiveEntry = (entry: TrackedEmissive, factor: number): void => {
    const intensity =
      entry.dayIntensity + (entry.nightIntensity - entry.dayIntensity) * factor;
    if (intensity > 0.005) {
      entry.mat.emissive.copy(entry.baseColor);
      entry.mat.emissiveIntensity = intensity;
    } else {
      entry.mat.emissive.copy(UNLIT_COLOR);
      entry.mat.emissiveIntensity = 0;
    }
  };

  const trackEmissive = (
    mat: THREE.MeshStandardMaterial,
    baseColor: THREE.Color,
    dayIntensity: number,
    nightIntensity: number,
  ): void => {
    if (trackedMatSet.has(mat)) return;
    trackedMatSet.add(mat);
    const entry: TrackedEmissive = {
      mat,
      baseColor: baseColor.clone(),
      dayIntensity,
      nightIntensity,
    };
    trackedEmissives.push(entry);
    applyEmissiveEntry(entry, currentNightFactor);
  };

  // =========================================================================
  // 1. 地面高さプロバイダ登録（接続歩道スロープ + 新都心 RoadsGround 2m高さマップ）
  // =========================================================================
  const removeGroundProvider = collisionWorld.addGroundHeightProvider((x, z) => {
    // 1-A. 接続道路の歩道スロープ (X ∈ [-166, -146], Z ∈ [±7.5, ±11.2])
    //      および新都心東境界 X = -166 外側 (|Z| > 11.2) の 1.5m なめらかスロープ補間
    if (x >= metrics.connectorEndX && x <= -146.0) {
      const az = Math.abs(z);
      if (az <= metrics.avenueHalfWidth) {
        return 0;
      }
      if (az <= 11.2) {
        // X = -146 (既存歩道 Y=0) -> X = -166 (新都心歩道 Y=0.20) へ緩やかに昇る
        const tX = Math.max(0, Math.min(1, (-146.0 - x) / 20.0));
        const curbT = Math.max(0, Math.min(1, (az - metrics.avenueHalfWidth) / 0.45));
        return metrics.sidewalkHeight * tX * curbT;
      }
      // PHASE 5-QA: X = -166.0 境界 (|Z| > 11.2) で 0.20m の急な段差が発生しないよう
      // X ∈ [-166.0, -164.5] の 1.5m 区間で RoadsGround 実測高さから Y=0 へ滑らかに補間する
      if (
        groundHeightGrid &&
        x <= metrics.connectorEndX + 1.5 &&
        z >= metrics.minZ &&
        z <= metrics.maxZ
      ) {
        const edgeH = sampleHeightGridBilinear(groundHeightGrid, metrics.connectorEndX, z);
        const rampT = Math.max(0, Math.min(1, 1 - (x - metrics.connectorEndX) / 1.5));
        return edgeH * rampT;
      }
      return 0;
    }

    // 1-B. 新都心エリア全域 (X ∈ [-724, -166], Z ∈ [-81, +153])
    if (
      x >= metrics.minX &&
      x <= metrics.maxX &&
      z >= metrics.minZ &&
      z <= metrics.maxZ
    ) {
      // 東西メイン大通り車道は常に Y = 0.00m（縁石 7.2..7.65m で滑らか補間）
      const az = Math.abs(z);
      if (az <= 7.2) {
        return 0;
      }
      if (groundHeightGrid) {
        const sampled = sampleHeightGridBilinear(groundHeightGrid, x, z);
        if (az < 7.65) {
          const blend = (az - 7.2) / 0.45;
          return sampled * blend;
        }
        return sampled;
      }
      // GLB ロード前フォールバック（大通り外側は Y = 0）
      return 0;
    }

    return null;
  });

  // =========================================================================
  // 2. 西側拡張エリア基礎地面スカート（地面の切れ目・虚空の完全防止、1DC）
  // =========================================================================
  const skirtMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x3b4046,
      roughness: 0.94,
      metalness: 0.02,
    }),
  );
  const skirtGeo = trackGeo(new THREE.PlaneGeometry(680, 480));
  const skirtMesh = new THREE.Mesh(skirtGeo, skirtMat);
  skirtMesh.name = 'WestNewTownGroundSkirt';
  skirtMesh.rotation.x = -Math.PI / 2;
  // 既存 outskirtsMesh (X ∈ [-180, +180], Y=-0.018) および RoadsGround (Y=0) の下へ配置し Zファイティング回避
  skirtMesh.position.set(-516, -0.026, 20);
  skirtMesh.castShadow = false;
  skirtMesh.receiveShadow = true;
  root.add(skirtMesh);

  // =========================================================================
  // 3. シームレス接続道路（外周西T字交差点 (-134, 0) 外縁 X=-142 -> 新都心ゲート X=-166.5）
  // =========================================================================
  buildWestConnectorRoad(
    root,
    asphaltMaterial,
    pavementMaterial,
    trackGeo,
    trackMat,
    trackTex,
    registerCollider,
    trackEmissive,
    nightOnlyObjects,
    nightOpacityMats,
    options.sharedPbr,
  );

  // =========================================================================
  // 4. 最適化済み新都心 GLB の非同期ロード＆InstancedMesh統合＆衝突/発光構築
  // =========================================================================
  const loadWestNewTownGlb = async (): Promise<void> => {
    try {
      const gltf = await getGltfLoader().loadAsync(WEST_NEW_TOWN_GLB_URL);
      if (isDisposed) return;

      const model = gltf.scene;
      loadedRoots.push(model);

      // 等身大配置ピボット: rotationY = Math.PI, origin = (-552, 0, -71.5)
      // 元 GLB は CCityRootNormalized (scale=0.01) 済みで、メイン大通り Z=-71.5 がワールド Z=0 へ一致
      const pivot = new THREE.Group();
      pivot.name = 'CCityBuildingSet1Pivot';
      pivot.position.set(metrics.originX, 0, metrics.originZ);
      pivot.rotation.y = metrics.rotationY;
      pivot.add(model);
      root.add(pivot);
      pivot.updateMatrixWorld(true);

      // 4-A. マテリアル正規化（PHASE 5-G4a: プラスチック光沢適正化＋共有512px建築法線）・昼夜発光・天候連動
      //      天候システム登録 (onRoadMaterialReady) より必ず前に完了させる
      const BUILDING_PBR_TUNING: Record<
        string,
        { roughness: number; metalness: number; normalScale: number }
      > = {
        paramount: { roughness: 0.76, metalness: 0.06, normalScale: 0.28 },
        clinic: { roughness: 0.78, metalness: 0.05, normalScale: 0.30 },
        laundrymat: { roughness: 0.80, metalness: 0.04, normalScale: 0.30 },
        fillerbuildings1: { roughness: 0.82, metalness: 0.04, normalScale: 0.32 },
        pawnshop: { roughness: 0.83, metalness: 0.04, normalScale: 0.32 },
        lmprojects: { roughness: 0.85, metalness: 0.03, normalScale: 0.34 },
        fishfactory: { roughness: 0.86, metalness: 0.05, normalScale: 0.35 },
      };

      const normalizedMats = new Set<THREE.MeshStandardMaterial>();
      const seenRoadMats = new Set<THREE.MeshStandardMaterial>();
      const sharedArchNormal = options.sharedPbr?.archConcreteNormalMap ?? null;

      model.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh)) return;
        obj.castShadow = false;
        obj.receiveShadow = true;

        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const mat of mats) {
          if (!(mat instanceof THREE.MeshStandardMaterial)) continue;
          if (normalizedMats.has(mat)) continue;
          normalizedMats.add(mat);

          mat.fog = true;
          if (mat.map) mat.map.anisotropy = aniso;
          if (mat.normalMap) mat.normalMap.anisotropy = aniso;
          if (mat.roughnessMap) mat.roughnessMap.anisotropy = aniso;
          if (mat.emissiveMap) mat.emissiveMap.anisotropy = aniso;

          const mn = mat.name.toLowerCase();
          if (mn === 'roadsground') {
            // 雨天濡れ基準値として正規化してから天候システムへ登録
            mat.roughness = 0.84;
            mat.metalness = 0.04;
            mat.envMapIntensity = 0.85;
            if (!mat.normalMap && sharedArchNormal) {
              mat.normalMap = sharedArchNormal;
              mat.normalScale.set(0.26, 0.26);
              mat.needsUpdate = true;
            }
            if (!seenRoadMats.has(mat)) {
              seenRoadMats.add(mat);
              options.onRoadMaterialReady?.(mat);
            }
          } else if (mn.includes('glow')) {
            configureGlowMaterial(mat, mn, trackEmissive);
          } else if (mn === 'elise') {
            // 駐車スポーツカーの塗装光沢は維持し夜間自発光のみオフ
            mat.emissive.copy(UNLIT_COLOR);
            mat.emissiveIntensity = 0;
          } else if (mn === 'tire') {
            mat.roughness = 0.88;
            mat.metalness = 0.02;
            mat.envMapIntensity = 0.76;
          } else if (mn === 'cityprops') {
            mat.roughness = 0.58;
            mat.metalness = 0.26;
            mat.envMapIntensity = 0.88;
          } else if (mn === 'basketball') {
            mat.roughness = 0.80;
            mat.metalness = 0.05;
            mat.envMapIntensity = 0.82;
            if (!mat.normalMap && sharedArchNormal) {
              mat.normalMap = sharedArchNormal;
              mat.normalScale.set(0.28, 0.28);
              mat.needsUpdate = true;
            }
          } else {
            const preset = BUILDING_PBR_TUNING[mn] ?? {
              roughness: 0.80,
              metalness: 0.04,
              normalScale: 0.30,
            };
            mat.roughness = preset.roughness;
            mat.metalness = preset.metalness;
            mat.envMapIntensity = 0.82;
            if (!mat.normalMap && sharedArchNormal) {
              mat.normalMap = sharedArchNormal;
              mat.normalScale.set(preset.normalScale, preset.normalScale);
              mat.needsUpdate = true;
            }
          }
        }
      });

      // 4-B. ノード分類（道路・建物・信号/街灯柱・駐車車両）
      //      InstancedMesh 統合前にワールド変換済みメッシュ情報を収集
      const roadMeshes: THREE.Mesh[] = [];
      const enclosedBuildingMeshes: THREE.Mesh[] = [];
      const openStructureMeshes: THREE.Mesh[] = [];
      const lampPoleWorldBases: Array<{ x: number; z: number; isSignal: boolean }> = [];
      const parkedCarMeshes: THREE.Mesh[] = [];

      const tempBox = new THREE.Box3();
      const tempVec = new THREE.Vector3();

      model.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh) || !obj.geometry) return;
        const primaryMat = Array.isArray(obj.material)
          ? obj.material[0]
          : obj.material;
        const matName = (primaryMat?.name ?? '').toLowerCase();
        const objName = obj.name.toLowerCase();

        if (matName === 'roadsground' || objName.includes('roadsground')) {
          roadMeshes.push(obj);
          return;
        }
        if (matName.includes('glow')) {
          // 発光専用パネル・ランプ面は衝突判定なし
          return;
        }
        if (matName === 'elise' || matName === 'tire') {
          parkedCarMeshes.push(obj);
          return;
        }
        if (objName.includes('polysurface750_cityprops')) {
          // 信号柱(25基) / 大通り街灯柱(8基)の柱根元をワールド座標で取得
          // ローカル mesh 原点 (0, 20, 0) が柱の中心根元
          tempVec.set(0, 20, 0).applyMatrix4(obj.matrixWorld);
          const isSignal = obj.parent?.name.startsWith('INSTGROUP_43_') ?? false;
          lampPoleWorldBases.push({ x: tempVec.x, z: tempVec.z, isSignal });
          return;
        }
        if (ENCLOSED_BUILDING_MATERIALS.has(matName)) {
          enclosedBuildingMeshes.push(obj);
          return;
        }
        if (OPEN_STRUCTURE_MATERIALS.has(matName)) {
          openStructureMeshes.push(obj);
        }
      });

      // 4-C. 道路・歩道 (RoadsGround) の 2m 解像度地面高さマップを構築
      groundHeightGrid = buildRoadGroundHeightGrid(roadMeshes);

      // 4-D. 建物本体のみの軽量 AABB 衝突＆カメラ遮蔽＆ミニマップ輪郭を自動生成
      const extractedRects = extractBuildingCollidersFromMeshes(
        enclosedBuildingMeshes,
        openStructureMeshes,
      );

      buildingColliderCount = 0;
      minimapBuildings.length = 0;
      for (let i = 0; i < extractedRects.length; i += 1) {
        const r = extractedRects[i];
        const w = r.maxX - r.minX;
        const d = r.maxZ - r.minZ;
        if (w < 0.45 || d < 0.45) continue;

        const cx = (r.minX + r.maxX) * 0.5;
        const cz = (r.minZ + r.maxZ) * 0.5;
        const maxY = Math.max(2.6, r.maxY);

        registerCollider(
          `wnt_bldg_${i}`,
          cx,
          cz,
          w,
          d,
          0,
          0.18,
          maxY,
        );
        buildingColliderCount += 1;

        // ミニマップ描画用（建物本体のみ主要輪郭を登録）
        if (!r.isFenceOnly && (w * d >= 12 || maxY >= 6.0)) {
          minimapBuildings.push({
            minX: r.minX,
            maxX: r.maxX,
            minZ: r.minZ,
            maxZ: r.maxZ,
            height: maxY,
          });
        }
      }

      // 4-E. 信号柱・大通り街灯柱 (33基) の細い支柱コライダー＋夜間路面ライトプール (1DC)
      let propColliderCount = 0;
      for (let i = 0; i < lampPoleWorldBases.length; i += 1) {
        const pole = lampPoleWorldBases[i];
        registerCollider(
          `wnt_pole_${i}`,
          pole.x,
          pole.z,
          0.56,
          0.56,
          0,
          0.2,
          11.2,
        );
        propColliderCount += 1;
      }

      if (lampPoleWorldBases.length > 0) {
        buildWestAvenueNightLightPools(
          root,
          lampPoleWorldBases,
          trackGeo,
          trackMat,
          trackTex,
          ownedInstancedMeshes,
          nightOnlyObjects,
          nightOpacityMats,
        );
      }

      // 4-F. 駐車車両 (elise) の実測 OBB コライダー登録＆雨濡れ登録
      if (parkedCarMeshes.length > 0) {
        const carBounds = new THREE.Box3();
        for (const cm of parkedCarMeshes) {
          tempBox.setFromObject(cm);
          carBounds.union(tempBox);
          options.onVehicleObjectReady?.(cm);
        }
        if (!carBounds.isEmpty()) {
          const cSize = new THREE.Vector3();
          const cCenter = new THREE.Vector3();
          carBounds.getSize(cSize);
          carBounds.getCenter(cCenter);
          registerCollider(
            'wnt_parked_elise',
            cCenter.x,
            cCenter.z,
            Math.max(1.6, cSize.x * 0.88),
            Math.max(2.0, cSize.z * 0.88),
            0,
            0.0,
            Math.max(1.5, cSize.y),
          );
          propColliderCount += 1;
        }
      }

      // 4-G. 事前展開済み INSTGROUP_* を THREE.InstancedMesh へ自動バッチ統合（794 -> ~74 DC）
      convertInstGroupsToInstancedMeshes(model, ownedInstancedMeshes);

      loaded = true;
      // ロード直後に現在の時間帯係数（夕方・夜ロード時含む）を即時同期
      applyNightState(currentNightFactor);

      options.onLoaded?.({
        buildingColliders: buildingColliderCount,
        propColliders: propColliderCount,
        totalColliders: colliderIds.length,
      });
    } catch (err: unknown) {
      console.warn('[WestNewTown] Failed to load ccity_building_set_1_opt.glb:', err);
    }
  };

  void loadWestNewTownGlb();

  // =========================================================================
  // 5. 昼夜切替連動制御
  // =========================================================================
  let lastNightFactor = -1;

  const applyNightState = (clamped: number): void => {
    const isLit = clamped > 0.03;
    for (let i = 0; i < trackedEmissives.length; i += 1) {
      applyEmissiveEntry(trackedEmissives[i], clamped);
    }
    for (let i = 0; i < nightOpacityMats.length; i += 1) {
      const item = nightOpacityMats[i];
      (item.mat as THREE.MeshBasicMaterial | THREE.SpriteMaterial).opacity =
        clamped * item.maxOpacity;
    }
    for (let i = 0; i < nightOnlyObjects.length; i += 1) {
      nightOnlyObjects[i].visible = isLit;
    }
  };

  const setNightFactor = (factor: number): void => {
    const clamped = Math.max(0, Math.min(1, factor));
    if (Math.abs(clamped - lastNightFactor) < 0.004) return;
    lastNightFactor = clamped;
    currentNightFactor = clamped;
    applyNightState(clamped);
  };

  setNightFactor(0);

  return {
    group: root,
    setNightFactor,
    getMinimapBuildings: () => minimapBuildings,
    getBuildingColliderCount: () => buildingColliderCount,
    getTotalColliderCount: () => colliderIds.length,
    isLoaded: () => loaded,
    dispose: () => {
      isDisposed = true;
      removeGroundProvider();
      groundHeightGrid = null;

      for (const id of colliderIds) {
        collisionWorld.removeCollider(id);
      }
      colliderIds.length = 0;
      minimapBuildings.length = 0;
      trackedEmissives.length = 0;
      trackedMatSet.clear();
      nightOnlyObjects.length = 0;
      nightOpacityMats.length = 0;

      scene.remove(root);

      const disposedGeos = new Set<THREE.BufferGeometry>();
      const disposedMats = new Set<THREE.Material>();
      const disposedTexs = new Set<THREE.Texture>();

      for (const inst of ownedInstancedMeshes) {
        inst.dispose();
      }
      ownedInstancedMeshes.length = 0;

      for (const g of ownedGeometries) {
        if (!disposedGeos.has(g)) {
          disposedGeos.add(g);
          g.dispose();
        }
      }
      ownedGeometries.length = 0;

      for (const m of ownedMaterials) {
        if (!disposedMats.has(m)) {
          disposedMats.add(m);
          m.dispose();
        }
      }
      ownedMaterials.length = 0;

      for (const t of ownedTextures) {
        if (!disposedTexs.has(t)) {
          disposedTexs.add(t);
          t.dispose();
        }
      }
      ownedTextures.length = 0;

      const disposeTree = (node: THREE.Object3D) => {
        node.traverse((obj) => {
          if (!(obj instanceof THREE.Mesh)) return;
          if (obj.geometry && !disposedGeos.has(obj.geometry)) {
            disposedGeos.add(obj.geometry);
            obj.geometry.dispose();
          }
          const mats = Array.isArray(obj.material)
            ? obj.material
            : [obj.material];
          for (const mat of mats) {
            if (!mat || disposedMats.has(mat)) continue;
            disposedMats.add(mat);
            const std = mat as THREE.MeshStandardMaterial;
            const maps: Array<THREE.Texture | null | undefined> = [
              std.map,
              std.normalMap,
              std.roughnessMap,
              std.metalnessMap,
              std.aoMap,
              std.emissiveMap,
            ];
            for (const tex of maps) {
              if (tex && !isSharedPbrTexture(tex) && !disposedTexs.has(tex)) {
                disposedTexs.add(tex);
                tex.dispose();
              }
            }
            mat.dispose();
          }
        });
      };

      for (const r of loadedRoots) {
        disposeTree(r);
      }
      loadedRoots.length = 0;
    },
  };
}

// ===========================================================================
// 1. 接続道路＆アプローチ設備構築（外周西T字交差点 (-134,0) -> 新都心ゲート (-166,0)）
// ===========================================================================

function buildWestConnectorRoad(
  parent: THREE.Group,
  asphaltMaterial: THREE.MeshStandardMaterial,
  pavementMaterial: THREE.MeshStandardMaterial,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  trackMat: <T extends THREE.Material>(m: T) => T,
  trackTex: <T extends THREE.Texture>(t: T) => T,
  registerCollider: (
    id: string,
    cx: number,
    cz: number,
    width: number,
    depth: number,
    rotationY: number,
    minY: number,
    maxY: number,
  ) => void,
  trackEmissive: (
    mat: THREE.MeshStandardMaterial,
    baseColor: THREE.Color,
    dayIntensity: number,
    nightIntensity: number,
  ) => void,
  nightOnlyObjects: THREE.Object3D[],
  nightOpacityMats: Array<{ mat: THREE.Material; maxOpacity: number }>,
  sharedPbr?: SharedPbrTexturePack,
): void {
  const m = CITY_METRICS.westNewTown;
  const xEast = m.connectorStartX; // -142.0 (外周西道路外縁と厳密接続)
  const xWest = m.connectorEndX - 0.5; // -166.5 (新都心 RoadsGround 東端 -166.0 へ0.5mラップし隙間ゼロ)
  const halfEast = CITY_METRICS.roadHalfWidth; // 6.0m (既存幹線幅12m)
  const halfWest = m.avenueHalfWidth; // 7.5m (新都心大通り幅15m)

  // 1-A. アスファルト接続車道（幅12m -> 幅15m へ滑らかに拡幅、共有 asphaltMaterial 使用）
  const roadGeo = trackGeo(
    createTaperedRoadGeometry(xEast, xWest, halfEast, halfWest, 0.006, 1 / 160),
  );
  const roadMesh = new THREE.Mesh(roadGeo, asphaltMaterial);
  roadMesh.name = 'WestConnectorAsphalt';
  roadMesh.castShadow = false;
  roadMesh.receiveShadow = true;
  parent.add(roadMesh);

  // 1-B. 接続道路両脇の歩道スロープ（東端 X=-146 Y=0.002 -> 西端 X=-166.2 Y=0.200 へ滑らか接続）
  const swXEast = -146.0;
  const swXWest = m.connectorEndX - 0.2; // -166.2
  const swOuterZ = halfWest + 3.5; // 11.0m
  for (const side of [-1, 1] as const) {
    const swGeo = trackGeo(
      createSlopedSidewalkGeometry(
        swXEast,
        swXWest,
        side * halfWest,
        side * swOuterZ,
        0.003,
        m.sidewalkHeight,
        1 / 74,
      ),
    );
    const swMesh = new THREE.Mesh(swGeo, pavementMaterial);
    swMesh.name = side < 0 ? 'WestConnectorSidewalkN' : 'WestConnectorSidewalkS';
    swMesh.castShadow = false;
    swMesh.receiveShadow = true;
    parent.add(swMesh);
  }

  // 1-C. 道路標示（オレンジ中央線・白外側線・外周交差点西側横断歩道、PHASE 5-G4a 共有256px擦れペイント）
  const whiteMarkMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xeaecef,
      map: sharedPbr?.roadMarkingMap ?? null,
      roughnessMap: sharedPbr?.roadMarkingRoughnessMap ?? null,
      roughness: sharedPbr ? 1.0 : 0.72,
      metalness: 0.02,
      envMapIntensity: 0.85,
      transparent: Boolean(sharedPbr),
      depthWrite: !sharedPbr,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
  );
  const yellowMarkMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xe3a82b,
      map: sharedPbr?.roadMarkingMap ?? null,
      roughnessMap: sharedPbr?.roadMarkingRoughnessMap ?? null,
      roughness: sharedPbr ? 1.0 : 0.7,
      metalness: 0.02,
      envMapIntensity: 0.85,
      transparent: Boolean(sharedPbr),
      depthWrite: !sharedPbr,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
  );

  const markY = 0.018;
  // ダブルイエロー風の2本中央線（新都心のダブルイエローセンターラインと視覚的統一）
  const centerLen = Math.abs(m.connectorEndX - -146.8); // 19.2m
  const centerCx = (-146.8 + m.connectorEndX) * 0.5; // -156.4
  const centerLineGeo = trackGeo(new THREE.PlaneGeometry(centerLen, 0.14));
  centerLineGeo.rotateX(-Math.PI / 2);
  for (const zOff of [-0.14, 0.14]) {
    const line = new THREE.Mesh(centerLineGeo, yellowMarkMat);
    line.position.set(centerCx, markY, zOff);
    line.castShadow = false;
    line.receiveShadow = true;
    parent.add(line);
  }

  // 両側の車道外側白実線（テーパー角追従）
  const edgeLen = Math.hypot(xWest - -146.5, halfWest - halfEast);
  const edgeMidX = (-146.5 + xWest) * 0.5;
  const edgeMidZ = (halfEast + halfWest) * 0.5 - 0.35;
  const edgeAngle = Math.atan2(halfWest - halfEast, Math.abs(xWest - -146.5));
  const edgeLineGeo = trackGeo(new THREE.PlaneGeometry(edgeLen, 0.16));
  edgeLineGeo.rotateX(-Math.PI / 2);
  for (const side of [-1, 1] as const) {
    const edgeLine = new THREE.Mesh(edgeLineGeo, whiteMarkMat);
    edgeLine.position.set(edgeMidX, markY, side * edgeMidZ);
    edgeLine.rotation.y = side * edgeAngle;
    edgeLine.castShadow = false;
    edgeLine.receiveShadow = true;
    parent.add(edgeLine);
  }

  // 外周西交差点 西側横断歩道（X = -144.4）
  const stripeCount = 8;
  const stripeSpan = halfEast * 2 - 1.4;
  const stripeStep = stripeSpan / stripeCount;
  const cwGeo = trackGeo(new THREE.PlaneGeometry(2.6, 0.5));
  cwGeo.rotateX(-Math.PI / 2);
  const cwInst = new THREE.InstancedMesh(cwGeo, whiteMarkMat, stripeCount);
  cwInst.castShadow = false;
  cwInst.receiveShadow = true;
  const dummy = new THREE.Object3D();
  for (let i = 0; i < stripeCount; i += 1) {
    const off = -stripeSpan * 0.5 + stripeStep * (i + 0.5);
    dummy.position.set(-144.4, markY, off);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    cwInst.setMatrixAt(i, dummy.matrix);
  }
  cwInst.instanceMatrix.needsUpdate = true;
  parent.add(cwInst);

  // 1-D. 接続アプローチのガードレール2本＋案内街灯2基（castShadow=false, 夜間点灯）
  const steelMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xeaf0f6,
      roughness: 0.38,
      metalness: 0.48,
    }),
  );
  const postMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x56606b,
      roughness: 0.44,
      metalness: 0.66,
    }),
  );
  const reflMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffb703,
      emissive: UNLIT_COLOR.clone(),
      emissiveIntensity: 0,
      roughness: 0.25,
      metalness: 0.1,
    }),
  );
  trackEmissive(reflMat, REFLECTOR_EMISSIVE, 0.0, 1.35);

  // PHASE 5-QA: 接続歩道の傾斜（X=-146 Y=0.003 -> X=-166.2 Y=0.200）へ
  // ガードレール支柱・ビーム・案内街灯を厳密接地させ、街灯に水平アームを接続する
  const sidewalkSlopeY = (px: number): number => {
    const t = Math.max(0, Math.min(1, (swXEast - px) / (swXEast - swXWest)));
    return 0.003 + (m.sidewalkHeight - 0.003) * t;
  };

  const railLen = 15.0; // X = -148.0 .. -163.0
  const railCx = -155.5;
  const railEastY = sidewalkSlopeY(-148.0);
  const railWestY = sidewalkSlopeY(-163.0);
  const railMidY = (railEastY + railWestY) * 0.5;
  const railTiltZ = -Math.atan2(railWestY - railEastY, railLen);
  const railBeamGeo = trackGeo(new THREE.BoxGeometry(railLen, 0.13, 0.11));
  const railPostGeo = trackGeo(new THREE.CylinderGeometry(0.055, 0.06, 0.78, 6));
  const reflGeo = trackGeo(new THREE.BoxGeometry(0.09, 0.09, 0.09));

  for (const side of [-1, 1] as const) {
    const rz = side * (halfWest + 0.45); // ±7.95m
    for (const hOff of [0.48, 0.68]) {
      const beam = new THREE.Mesh(railBeamGeo, steelMat);
      beam.position.set(railCx, railMidY + hOff, rz);
      beam.rotation.z = railTiltZ;
      beam.castShadow = false;
      beam.receiveShadow = true;
      parent.add(beam);
    }
    for (let k = 0; k < 6; k += 1) {
      const px = -148.0 - k * 3.0;
      const py = sidewalkSlopeY(px);
      const post = new THREE.Mesh(railPostGeo, postMat);
      post.position.set(px, py + 0.39, rz);
      post.castShadow = false;
      parent.add(post);
      if (k % 2 === 0) {
        const refl = new THREE.Mesh(reflGeo, reflMat);
        refl.position.set(px, py + 0.83, rz);
        refl.castShadow = false;
        parent.add(refl);
      }
    }
    registerCollider(
      side < 0 ? 'wnt_conn_guardrail_n' : 'wnt_conn_guardrail_s',
      railCx,
      rz,
      railLen,
      0.28,
      0,
      railEastY,
      railWestY + 0.85,
    );
  }

  // 接続アプローチの街灯2基（X = -155.5, Z = ±8.55）
  const lampLensMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xdbe3eb,
      emissive: UNLIT_COLOR.clone(),
      emissiveIntensity: 0,
      roughness: 0.25,
      metalness: 0.05,
    }),
  );
  trackEmissive(lampLensMat, LAMP_GLOW_COLOR, 0.0, 1.9);

  const haloTex = trackTex(
    createRadialGlowTexture(
      128,
      'rgba(255, 240, 200, 1.0)',
      'rgba(255, 198, 120, 0.42)',
      'rgba(255, 160, 64, 0.0)',
    ),
  );
  const haloMat = trackMat(
    new THREE.SpriteMaterial({
      map: haloTex,
      color: 0xffe4b0,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: true,
    }),
  );
  nightOpacityMats.push({ mat: haloMat, maxOpacity: 0.56 });

  const lampPoleGeo = trackGeo(new THREE.CylinderGeometry(0.06, 0.095, 5.8, 8));
  const lampArmGeo = trackGeo(new THREE.BoxGeometry(0.1, 0.1, 0.96));
  const lampHeadGeo = trackGeo(new THREE.BoxGeometry(0.32, 0.12, 0.65));

  for (const side of [-1, 1] as const) {
    const lx = -155.5;
    const lz = side * (halfWest + 1.05); // ±8.55m
    const lampBaseY = sidewalkSlopeY(lx);

    const pole = new THREE.Mesh(lampPoleGeo, postMat);
    pole.position.set(lx, lampBaseY + 2.9, lz);
    pole.castShadow = false;
    parent.add(pole);

    const arm = new THREE.Mesh(lampArmGeo, postMat);
    arm.position.set(lx, lampBaseY + 5.76, lz - side * 0.45);
    arm.castShadow = false;
    parent.add(arm);

    const head = new THREE.Mesh(lampHeadGeo, lampLensMat);
    head.position.set(lx, lampBaseY + 5.72, lz - side * 0.9);
    head.castShadow = false;
    parent.add(head);

    const halo = new THREE.Sprite(haloMat);
    halo.position.set(lx, lampBaseY + 5.62, lz - side * 0.9);
    halo.scale.set(2.5, 2.5, 1);
    halo.visible = false;
    parent.add(halo);
    nightOnlyObjects.push(halo);

    registerCollider(
      side < 0 ? 'wnt_conn_lamp_n' : 'wnt_conn_lamp_s',
      lx,
      lz,
      0.28,
      0.28,
      0,
      lampBaseY,
      lampBaseY + 5.9,
    );
  }
}

function createTaperedRoadGeometry(
  xEast: number,
  xWest: number,
  halfEast: number,
  halfWest: number,
  y: number,
  uvPerMeter: number,
): THREE.BufferGeometry {
  // xWest < xEast, +Y 法線になる反時計回り
  const positions = new Float32Array([
    xWest, y, -halfWest,
    xWest, y, halfWest,
    xEast, y, halfEast,
    xEast, y, -halfEast,
  ]);
  const normals = new Float32Array([
    0, 1, 0,
    0, 1, 0,
    0, 1, 0,
    0, 1, 0,
  ]);
  const uvs = new Float32Array([
    xWest * uvPerMeter, -halfWest * uvPerMeter,
    xWest * uvPerMeter, halfWest * uvPerMeter,
    xEast * uvPerMeter, halfEast * uvPerMeter,
    xEast * uvPerMeter, -halfEast * uvPerMeter,
  ]);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex([0, 1, 2, 0, 2, 3]);
  return geo;
}

function createSlopedSidewalkGeometry(
  xEast: number,
  xWest: number,
  zA: number,
  zB: number,
  yEast: number,
  yWest: number,
  uvPerMeter: number,
): THREE.BufferGeometry {
  const zMin = Math.min(zA, zB);
  const zMax = Math.max(zA, zB);
  const positions = new Float32Array([
    xWest, yWest, zMin,
    xWest, yWest, zMax,
    xEast, yEast, zMax,
    xEast, yEast, zMin,
  ]);
  const uvs = new Float32Array([
    xWest * uvPerMeter, zMin * uvPerMeter,
    xWest * uvPerMeter, zMax * uvPerMeter,
    xEast * uvPerMeter, zMax * uvPerMeter,
    xEast * uvPerMeter, zMin * uvPerMeter,
  ]);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex([0, 1, 2, 0, 2, 3]);
  geo.computeVertexNormals();
  return geo;
}

// ===========================================================================
// 2. *GLOW 昼夜発光マテリアル分類＆夜間大通りライトプール (1DC)
// ===========================================================================

function configureGlowMaterial(
  mat: THREE.MeshStandardMaterial,
  lowerName: string,
  trackEmissive: (
    mat: THREE.MeshStandardMaterial,
    baseColor: THREE.Color,
    dayIntensity: number,
    nightIntensity: number,
  ) => void,
): void {
  if (lowerName === 'redglow') {
    trackEmissive(mat, RED_SIGNAL_COLOR, 0.35, 1.65);
    return;
  }
  if (lowerName === 'greenglow') {
    trackEmissive(mat, GREEN_SIGNAL_COLOR, 0.35, 1.65);
    return;
  }
  if (lowerName === 'whiteglow' || lowerName === 'whiteglow1') {
    trackEmissive(mat, LAMP_GLOW_COLOR, 0.0, 2.0);
    return;
  }
  if (lowerName === 'cityprops1glow') {
    if (!mat.emissiveMap && mat.map) mat.emissiveMap = mat.map;
    trackEmissive(mat, NEON_GLOW_COLOR, 0.04, 1.38);
    return;
  }
  if (lowerName === 'lmprojects1glow') {
    if (!mat.emissiveMap && mat.map) mat.emissiveMap = mat.map;
    trackEmissive(mat, WARM_GLOW_COLOR, 0.0, 1.38);
    return;
  }
  // Paramount1GLOW, FillerBuildings1GLOW, FishFactory1GLOW, Pawnshop1GLOW
  if (!mat.emissiveMap && mat.map) mat.emissiveMap = mat.map;
  const nightInt =
    lowerName.includes('paramount') || lowerName.includes('pawnshop')
      ? 1.58
      : 1.45;
  trackEmissive(mat, NEON_GLOW_COLOR, 0.0, nightInt);
}

function buildWestAvenueNightLightPools(
  parent: THREE.Group,
  poles: ReadonlyArray<{ x: number; z: number; isSignal: boolean }>,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  trackMat: <T extends THREE.Material>(m: T) => T,
  trackTex: <T extends THREE.Texture>(t: T) => T,
  ownedInstancedMeshes: THREE.InstancedMesh[],
  nightOnlyObjects: THREE.Object3D[],
  nightOpacityMats: Array<{ mat: THREE.Material; maxOpacity: number }>,
): void {
  const poolTex = trackTex(
    createRadialGlowTexture(
      128,
      'rgba(255, 226, 174, 0.72)',
      'rgba(255, 198, 122, 0.26)',
      'rgba(255, 168, 84, 0.0)',
    ),
  );
  const poolMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: poolTex,
      color: 0xffd79b,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
  );
  nightOpacityMats.push({ mat: poolMat, maxOpacity: 0.26 });

  const poolGeo = trackGeo(new THREE.PlaneGeometry(11.0, 11.0));
  poolGeo.rotateX(-Math.PI / 2);

  const inst = new THREE.InstancedMesh(poolGeo, poolMat, poles.length);
  inst.name = 'WestNewTownAvenueLightPools';
  inst.castShadow = false;
  inst.receiveShadow = false;
  inst.frustumCulled = false;
  inst.visible = false;

  const dummy = new THREE.Object3D();
  for (let i = 0; i < poles.length; i += 1) {
    const p = poles[i];
    // 歩道縁 (±7.5m) から大通り車道側へ少し寄せて路面を照らす
    const roadBiasZ = p.z >= 0 ? p.z - 2.4 : p.z + 2.4;
    const poolScale = p.isSignal ? 1.15 : 0.95;
    dummy.position.set(p.x, 0.028, roadBiasZ);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(poolScale, 1, poolScale);
    dummy.updateMatrix();
    inst.setMatrixAt(i, dummy.matrix);
  }
  inst.instanceMatrix.needsUpdate = true;
  parent.add(inst);
  ownedInstancedMeshes.push(inst);
  nightOnlyObjects.push(inst);
}

// ===========================================================================
// 3. 事前展開済み INSTGROUP_* の THREE.InstancedMesh 自動バッチ統合
// ===========================================================================

function convertInstGroupsToInstancedMeshes(
  modelRoot: THREE.Object3D,
  ownedInstancedMeshes: THREE.InstancedMesh[],
): void {
  const instGroups: THREE.Object3D[] = [];
  modelRoot.traverse((obj) => {
    if (obj.name.startsWith('INSTGROUP_')) {
      instGroups.push(obj);
    }
  });

  const groupInvWorld = new THREE.Matrix4();
  const relMatrix = new THREE.Matrix4();

  for (const group of instGroups) {
    group.updateMatrixWorld(true);
    groupInvWorld.copy(group.matrixWorld).invert();

    // (geometry, material) ペアごとにインスタンス行列を収集
    const buckets = new Map<
      string,
      {
        geometry: THREE.BufferGeometry;
        material: THREE.Material | THREE.Material[];
        matrices: THREE.Matrix4[];
      }
    >();

    const childMeshes: THREE.Mesh[] = [];
    group.traverse((child) => {
      if (child instanceof THREE.Mesh && child.geometry) {
        childMeshes.push(child);
      }
    });

    if (childMeshes.length < 2) continue;

    for (const m of childMeshes) {
      const matKey = Array.isArray(m.material)
        ? m.material.map((x) => x.uuid).join('|')
        : m.material.uuid;
      const key = `${m.geometry.uuid}__${matKey}`;
      let bucket = buckets.get(key);
      if (!bucket) {
        bucket = {
          geometry: m.geometry,
          material: m.material,
          matrices: [],
        };
        buckets.set(key, bucket);
      }
      relMatrix.multiplyMatrices(groupInvWorld, m.matrixWorld);
      bucket.matrices.push(relMatrix.clone());
    }

    // 元の個別子ノードを取り外し、1ドローコールの InstancedMesh へ差し替え
    while (group.children.length > 0) {
      group.remove(group.children[0]);
    }

    let bucketIdx = 0;
    for (const bucket of buckets.values()) {
      const inst = new THREE.InstancedMesh(
        bucket.geometry,
        bucket.material,
        bucket.matrices.length,
      );
      inst.name = `${group.name}_batched_${bucketIdx}`;
      inst.castShadow = false;
      inst.receiveShadow = true;
      inst.frustumCulled = false;
      for (let i = 0; i < bucket.matrices.length; i += 1) {
        inst.setMatrixAt(i, bucket.matrices[i]);
      }
      inst.instanceMatrix.needsUpdate = true;
      group.add(inst);
      ownedInstancedMeshes.push(inst);
      bucketIdx += 1;
    }
  }
}

// ===========================================================================
// 4. RoadsGround 2m 解像度 地面高さマップ構築（車道 Y=0 / 歩道 Y=0.20）
// ===========================================================================

function buildRoadGroundHeightGrid(roadMeshes: readonly THREE.Mesh[]): HeightGrid {
  const m = CITY_METRICS.westNewTown;
  const cellSize = 2.0;
  const minX = m.minX;
  const minZ = m.minZ;
  const cols = Math.ceil((m.maxX - m.minX) / cellSize);
  const rows = Math.ceil((m.maxZ - m.minZ) / cellSize);
  const heights = new Float32Array(cols * rows);

  const v0 = new THREE.Vector3();
  const v1 = new THREE.Vector3();
  const v2 = new THREE.Vector3();

  for (const mesh of roadMeshes) {
    const geom = mesh.geometry;
    const pos = geom.getAttribute('position');
    if (!pos) continue;
    const idx = geom.getIndex();
    const triCount = idx ? Math.floor(idx.count / 3) : Math.floor(pos.count / 3);
    const mw = mesh.matrixWorld;

    for (let t = 0; t < triCount; t += 1) {
      const i0 = idx ? idx.getX(t * 3) : t * 3;
      const i1 = idx ? idx.getX(t * 3 + 1) : t * 3 + 1;
      const i2 = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;

      v0.fromBufferAttribute(pos, i0).applyMatrix4(mw);
      v1.fromBufferAttribute(pos, i1).applyMatrix4(mw);
      v2.fromBufferAttribute(pos, i2).applyMatrix4(mw);

      // 歩道上面（avgY > 0.12m かつほぼ水平）の三角形だけ 0.20m としてラスタライズ
      const avgY = (v0.y + v1.y + v2.y) / 3;
      if (avgY < 0.12 || avgY > 0.35) continue;

      const minTx = Math.min(v0.x, v1.x, v2.x);
      const maxTx = Math.max(v0.x, v1.x, v2.x);
      const minTz = Math.min(v0.z, v1.z, v2.z);
      const maxTz = Math.max(v0.z, v1.z, v2.z);

      const c0 = Math.max(0, Math.floor((minTx - minX) / cellSize));
      const c1 = Math.min(cols - 1, Math.floor((maxTx - minX) / cellSize));
      const r0 = Math.max(0, Math.floor((minTz - minZ) / cellSize));
      const r1 = Math.min(rows - 1, Math.floor((maxTz - minZ) / cellSize));

      const clampedH = Math.min(m.sidewalkHeight, Math.max(0, avgY));

      for (let r = r0; r <= r1; r += 1) {
        const cz = minZ + (r + 0.5) * cellSize;
        for (let c = c0; c <= c1; c += 1) {
          const cx = minX + (c + 0.5) * cellSize;
          if (pointInTriangle2D(cx, cz, v0.x, v0.z, v1.x, v1.z, v2.x, v2.z)) {
            const cellIdx = r * cols + c;
            if (clampedH > heights[cellIdx]) {
              heights[cellIdx] = clampedH;
            }
          }
        }
      }
    }
  }

  return { minX, minZ, cellSize, cols, rows, heights };
}

function sampleHeightGridBilinear(
  grid: HeightGrid,
  x: number,
  z: number,
): number {
  const fx = (x - grid.minX) / grid.cellSize - 0.5;
  const fz = (z - grid.minZ) / grid.cellSize - 0.5;
  const c0 = Math.max(0, Math.min(grid.cols - 1, Math.floor(fx)));
  const r0 = Math.max(0, Math.min(grid.rows - 1, Math.floor(fz)));
  const c1 = Math.min(grid.cols - 1, c0 + 1);
  const r1 = Math.min(grid.rows - 1, r0 + 1);
  const tx = Math.max(0, Math.min(1, fx - c0));
  const tz = Math.max(0, Math.min(1, fz - r0));

  const h00 = grid.heights[r0 * grid.cols + c0];
  const h10 = grid.heights[r0 * grid.cols + c1];
  const h01 = grid.heights[r1 * grid.cols + c0];
  const h11 = grid.heights[r1 * grid.cols + c1];

  const h0 = h00 + (h10 - h00) * tx;
  const h1 = h01 + (h11 - h01) * tx;
  return h0 + (h1 - h0) * tz;
}

// ===========================================================================
// 5. 建物本体専用・軽量 AABB 自動抽出（1mグリッド壁面ラスタライズ + 外部BFS + 極大矩形分解）
// ===========================================================================

function extractBuildingCollidersFromMeshes(
  enclosedMeshes: readonly THREE.Mesh[],
  openMeshes: readonly THREE.Mesh[],
): ExtractedBuildingRect[] {
  const m = CITY_METRICS.westNewTown;
  const cellSize = 1.0;
  const pad = 2.0;
  const minX = Math.floor(m.minX - pad);
  const minZ = Math.floor(m.minZ - pad);
  const cols = Math.ceil(m.maxX + pad - minX);
  const rows = Math.ceil(m.maxZ + pad - minZ);
  const totalCells = cols * rows;

  const enclosedWallMask = new Uint8Array(totalCells);
  const openWallMask = new Uint8Array(totalCells);
  const cellMaxY = new Float32Array(totalCells);

  const v0 = new THREE.Vector3();
  const v1 = new THREE.Vector3();
  const v2 = new THREE.Vector3();
  const e1 = new THREE.Vector3();
  const e2 = new THREE.Vector3();
  const triNormal = new THREE.Vector3();

  const markCell = (
    mask: Uint8Array,
    x: number,
    z: number,
    heightY: number,
  ) => {
    const c = Math.floor((x - minX) / cellSize);
    const r = Math.floor((z - minZ) / cellSize);
    if (c < 0 || c >= cols || r < 0 || r >= rows) return;
    const idx = r * cols + c;
    mask[idx] = 1;
    if (heightY > cellMaxY[idx]) cellMaxY[idx] = heightY;
  };

  const rasterizeSegment2D = (
    mask: Uint8Array,
    ax: number,
    az: number,
    bx: number,
    bz: number,
    triMaxY: number,
  ) => {
    const segLen = Math.hypot(bx - ax, bz - az);
    const steps = Math.max(1, Math.ceil(segLen / 0.35));
    for (let s = 0; s <= steps; s += 1) {
      const f = s / steps;
      markCell(mask, ax + (bx - ax) * f, az + (bz - az) * f, triMaxY);
    }
  };

  /**
   * 3D 三角形と水平断面 Y = sliceY の交差線分を厳密計算してラスタライズする。
   * 巨大な 1 枚壁クワッド（0.2m -> 20m）でも端から端まで穴あきゼロで 100% 正確に壁断面を捕捉し、
   * Y = 0.20m の水平床プレーンや Y > 3.5m の高所看板・庇は数学的に自動除外される。
   */
  const sliceTriangleAtY = (
    mask: Uint8Array,
    a: THREE.Vector3,
    b: THREE.Vector3,
    c: THREE.Vector3,
    sliceY: number,
    triMaxY: number,
  ) => {
    let hitCount = 0;
    let p0x = 0;
    let p0z = 0;
    let p1x = 0;
    let p1z = 0;

    const testEdge = (u: THREE.Vector3, v: THREE.Vector3) => {
      const du = u.y - sliceY;
      const dv = v.y - sliceY;
      if ((du > 0 && dv > 0) || (du < 0 && dv < 0)) return;
      const denom = v.y - u.y;
      if (Math.abs(denom) < 1e-6) {
        // 辺全体がほぼスライス面上に乗っている場合は両端を採用
        if (hitCount === 0) {
          p0x = u.x;
          p0z = u.z;
          p1x = v.x;
          p1z = v.z;
          hitCount = 2;
        }
        return;
      }
      const t = (sliceY - u.y) / denom;
      if (t < -1e-4 || t > 1 + 1e-4) return;
      const clampedT = t < 0 ? 0 : t > 1 ? 1 : t;
      const ix = u.x + (v.x - u.x) * clampedT;
      const iz = u.z + (v.z - u.z) * clampedT;
      if (hitCount === 0) {
        p0x = ix;
        p0z = iz;
        hitCount = 1;
      } else if (
        hitCount === 1 &&
        Math.hypot(ix - p0x, iz - p0z) > 1e-3
      ) {
        p1x = ix;
        p1z = iz;
        hitCount = 2;
      }
    };

    testEdge(a, b);
    testEdge(b, c);
    testEdge(c, a);

    if (hitCount >= 2) {
      rasterizeSegment2D(mask, p0x, p0z, p1x, p1z, triMaxY);
    } else if (hitCount === 1) {
      markCell(mask, p0x, p0z, triMaxY);
    }
  };

  const SLICE_HEIGHTS: readonly number[] = [0.8, 1.6, 2.8];

  const rasterizeMeshes = (
    meshes: readonly THREE.Mesh[],
    targetMask: Uint8Array,
  ) => {
    for (const mesh of meshes) {
      const geom = mesh.geometry;
      const pos = geom.getAttribute('position');
      if (!pos) continue;
      const idx = geom.getIndex();
      const triCount = idx ? Math.floor(idx.count / 3) : Math.floor(pos.count / 3);
      const mw = mesh.matrixWorld;

      for (let t = 0; t < triCount; t += 1) {
        const i0 = idx ? idx.getX(t * 3) : t * 3;
        const i1 = idx ? idx.getX(t * 3 + 1) : t * 3 + 1;
        const i2 = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;

        v0.fromBufferAttribute(pos, i0).applyMatrix4(mw);
        v1.fromBufferAttribute(pos, i1).applyMatrix4(mw);
        v2.fromBufferAttribute(pos, i2).applyMatrix4(mw);

        const triMinY = Math.min(v0.y, v1.y, v2.y);
        const triMaxY = Math.max(v0.y, v1.y, v2.y);

        // 屋根・上層階の最大高さもカメラ遮蔽のため cellMaxY へ記録
        if (triMaxY > 1.2) {
          const minTx = Math.min(v0.x, v1.x, v2.x);
          const maxTx = Math.max(v0.x, v1.x, v2.x);
          const minTz = Math.min(v0.z, v1.z, v2.z);
          const maxTz = Math.max(v0.z, v1.z, v2.z);
          const area2D = Math.abs(
            (v1.x - v0.x) * (v2.z - v0.z) - (v2.x - v0.x) * (v1.z - v0.z),
          );
          if (area2D > 0.25) {
            const c0 = Math.max(0, Math.floor((minTx - minX) / cellSize));
            const c1 = Math.min(cols - 1, Math.floor((maxTx - minX) / cellSize));
            const r0 = Math.max(0, Math.floor((minTz - minZ) / cellSize));
            const r1 = Math.min(rows - 1, Math.floor((maxTz - minZ) / cellSize));
            for (let r = r0; r <= r1; r += 1) {
              const cz = minZ + (r + 0.5) * cellSize;
              for (let c = c0; c <= c1; c += 1) {
                const cx = minX + (c + 0.5) * cellSize;
                if (pointInTriangle2D(cx, cz, v0.x, v0.z, v1.x, v1.z, v2.x, v2.z)) {
                  const ci = r * cols + c;
                  if (triMaxY > cellMaxY[ci]) cellMaxY[ci] = triMaxY;
                }
              }
            }
          }
        }

        // 地上階スライス帯 [0.8m, 2.8m] と交差しない三角形はスキップ（床プレート Y=0.20 や高所看板を完全除外）
        if (triMaxY < 0.78 || triMinY > 2.82) continue;

        // 水平な面（|normal.y| > 0.92）は壁ではなく床・天井なので除外
        e1.subVectors(v1, v0);
        e2.subVectors(v2, v0);
        triNormal.crossVectors(e1, e2);
        const nLen = triNormal.length();
        if (nLen < 1e-6) continue;
        const absNy = Math.abs(triNormal.y / nLen);
        if (absNy > 0.92) continue;

        // 3つの高さ水平断面 (0.8m, 1.6m, 2.8m) で壁面三角形を厳密スライスして連続ラスタライズ
        for (let s = 0; s < SLICE_HEIGHTS.length; s += 1) {
          const sy = SLICE_HEIGHTS[s];
          if (triMinY <= sy && triMaxY >= sy) {
            sliceTriangleAtY(targetMask, v0, v1, v2, sy, triMaxY);
          }
        }
      }
    }
  };

  rasterizeMeshes(enclosedMeshes, enclosedWallMask);
  rasterizeMeshes(openMeshes, openWallMask);

  // 東西メイン大通り車道 (Z ∈ [-7.4, +7.4]) には絶対に建物コライダーがはみ出さないようクリアランス保護
  const clearAvenueBand = (mask: Uint8Array) => {
    const rMin = Math.max(0, Math.floor((-7.4 - minZ) / cellSize));
    const rMax = Math.min(rows - 1, Math.floor((7.4 - minZ) / cellSize));
    for (let r = rMin; r <= rMax; r += 1) {
      const rowOff = r * cols;
      for (let c = 0; c < cols; c += 1) {
        mask[rowOff + c] = 0;
      }
    }
  };
  clearAvenueBand(enclosedWallMask);
  clearAvenueBand(openWallMask);

  // 外部 BFS フラッドフィルにより、密閉ビルの内部だけを solid 充填（道路・歩道・中庭・空き地は完全開放）
  const outsideVisited = new Uint8Array(totalCells);
  const bfsQueue = new Int32Array(totalCells);
  let qHead = 0;
  let qTail = 0;

  const enqueueIfOpen = (c: number, r: number) => {
    const idx = r * cols + c;
    if (outsideVisited[idx] || enclosedWallMask[idx]) return;
    outsideVisited[idx] = 1;
    bfsQueue[qTail] = idx;
    qTail += 1;
  };

  for (let c = 0; c < cols; c += 1) {
    enqueueIfOpen(c, 0);
    enqueueIfOpen(c, rows - 1);
  }
  for (let r = 0; r < rows; r += 1) {
    enqueueIfOpen(0, r);
    enqueueIfOpen(cols - 1, r);
  }

  while (qHead < qTail) {
    const cur = bfsQueue[qHead];
    qHead += 1;
    const r = Math.floor(cur / cols);
    const c = cur - r * cols;
    if (c > 0) enqueueIfOpen(c - 1, r);
    if (c + 1 < cols) enqueueIfOpen(c + 1, r);
    if (r > 0) enqueueIfOpen(c, r - 1);
    if (r + 1 < rows) enqueueIfOpen(c, r + 1);
  }

  // 未到達の内部領域ごとに連結成分チェックし、「建物内部（面積<=2200㎡かつ屋根あり）」のみ充填
  const solidEnclosed = new Uint8Array(enclosedWallMask);
  const interiorChecked = new Uint8Array(totalCells);
  const compCells: number[] = [];

  for (let idx = 0; idx < totalCells; idx += 1) {
    if (outsideVisited[idx] || enclosedWallMask[idx] || interiorChecked[idx]) {
      continue;
    }
    compCells.length = 0;
    qHead = 0;
    qTail = 0;
    interiorChecked[idx] = 1;
    bfsQueue[qTail] = idx;
    qTail += 1;

    let roofCells = 0;
    let maxHeightInComp = 0;

    while (qHead < qTail) {
      const cur = bfsQueue[qHead];
      qHead += 1;
      compCells.push(cur);
      if (cellMaxY[cur] > 3.0) {
        roofCells += 1;
        if (cellMaxY[cur] > maxHeightInComp) maxHeightInComp = cellMaxY[cur];
      }
      const r = Math.floor(cur / cols);
      const c = cur - r * cols;
      const neighbors = [
        c > 0 ? cur - 1 : -1,
        c + 1 < cols ? cur + 1 : -1,
        r > 0 ? cur - cols : -1,
        r + 1 < rows ? cur + cols : -1,
      ];
      for (const nb of neighbors) {
        if (
          nb >= 0 &&
          !outsideVisited[nb] &&
          !enclosedWallMask[nb] &&
          !interiorChecked[nb]
        ) {
          interiorChecked[nb] = 1;
          bfsQueue[qTail] = nb;
          qTail += 1;
        }
      }
    }

    // 屋根がある建物内部（または小規模コア <= 450㎡）なら内部を充填してコライダー数を最小化
    const isBuildingInterior =
      compCells.length <= 2200 &&
      (compCells.length <= 450 || roofCells / compCells.length >= 0.2);

    if (isBuildingInterior) {
      const fillH = maxHeightInComp > 3.0 ? maxHeightInComp : 10.0;
      for (let i = 0; i < compCells.length; i += 1) {
        const ci = compCells[i];
        solidEnclosed[ci] = 1;
        if (cellMaxY[ci] < fillH) cellMaxY[ci] = fillH;
      }
    }
  }

  // 極大矩形貪欲分解（密閉ビル群＋屋外構造物フェンス）
  // PHASE 5-QA: 西側新都心 (558m × 234m / 190棟) で建物コライダーの打ち切り漏れが発生しないよう上限を拡大
  const results: ExtractedBuildingRect[] = [];
  decomposeGridIntoMaximalRects(
    solidEnclosed,
    cellMaxY,
    cols,
    rows,
    minX,
    minZ,
    cellSize,
    false,
    180,
    results,
  );

  // 屋外バスケットコート等のフェンスは建物と重複しないセルだけ薄い壁として抽出
  for (let i = 0; i < totalCells; i += 1) {
    if (solidEnclosed[i]) openWallMask[i] = 0;
  }
  decomposeGridIntoMaximalRects(
    openWallMask,
    cellMaxY,
    cols,
    rows,
    minX,
    minZ,
    cellSize,
    true,
    40,
    results,
  );

  return results;
}

function decomposeGridIntoMaximalRects(
  grid: Uint8Array,
  cellMaxY: Float32Array,
  cols: number,
  rows: number,
  minX: number,
  minZ: number,
  cellSize: number,
  isFenceOnly: boolean,
  maxRects: number,
  out: ExtractedBuildingRect[],
): void {
  const work = new Uint8Array(grid);
  const hist = new Int32Array(cols);
  const stackCols = new Int32Array(cols + 1);
  const stackHeights = new Int32Array(cols + 1);

  for (let count = 0; count < maxRects; count += 1) {
    hist.fill(0);
    let bestArea = 0;
    let bestC0 = 0;
    let bestC1 = 0;
    let bestR0 = 0;
    let bestR1 = 0;

    // ヒストグラム法で現在の残存グリッドから最大面積矩形を O(cols * rows) で厳密発見
    for (let r = 0; r < rows; r += 1) {
      const rowOff = r * cols;
      for (let c = 0; c < cols; c += 1) {
        hist[c] = work[rowOff + c] ? hist[c] + 1 : 0;
      }

      let sp = 0;
      for (let c = 0; c <= cols; c += 1) {
        const curH = c < cols ? hist[c] : 0;
        let startCol = c;
        while (sp > 0 && stackHeights[sp - 1] > curH) {
          sp -= 1;
          const h = stackHeights[sp];
          const sc = stackCols[sp];
          const area = h * (c - sc);
          if (area > bestArea) {
            bestArea = area;
            bestC0 = sc;
            bestC1 = c - 1;
            bestR0 = r - h + 1;
            bestR1 = r;
          }
          startCol = sc;
        }
        if (sp === 0 || stackHeights[sp - 1] < curH) {
          stackCols[sp] = startCol;
          stackHeights[sp] = curH;
          sp += 1;
        }
      }
    }

    // 面積2㎡未満の微小ノイズ破片は歩道引っかかり防止のため打ち切り
    const minArea = isFenceOnly ? 3 : 4;
    if (bestArea < minArea) break;

    let rectMaxY = 0;
    for (let r = bestR0; r <= bestR1; r += 1) {
      const rowOff = r * cols;
      for (let c = bestC0; c <= bestC1; c += 1) {
        const idx = rowOff + c;
        work[idx] = 0;
        if (cellMaxY[idx] > rectMaxY) rectMaxY = cellMaxY[idx];
      }
    }

    const rawMinX = minX + bestC0 * cellSize;
    const rawMaxX = minX + (bestC1 + 1) * cellSize;
    const rawMinZ = minZ + bestR0 * cellSize;
    const rawMaxZ = minZ + (bestR1 + 1) * cellSize;

    // 歩道での微小引っかかりを避けるため、幅/奥行が十分な辺は 0.25m 内側へ収める
    const shrinkX = rawMaxX - rawMinX >= 3.0 ? 0.25 : 0.1;
    const shrinkZ = rawMaxZ - rawMinZ >= 3.0 ? 0.25 : 0.1;

    out.push({
      minX: rawMinX + shrinkX,
      maxX: rawMaxX - shrinkX,
      minZ: rawMinZ + shrinkZ,
      maxZ: rawMaxZ - shrinkZ,
      maxY: Math.max(isFenceOnly ? 3.8 : 6.0, rectMaxY),
      isFenceOnly,
    });
  }
}

function pointInTriangle2D(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number,
  cx: number,
  cz: number,
): boolean {
  const d1 = (px - bx) * (az - bz) - (ax - bx) * (pz - bz);
  const d2 = (px - cx) * (bz - cz) - (bx - cx) * (pz - cz);
  const d3 = (px - ax) * (cz - az) - (cx - ax) * (pz - az);
  const hasNeg = d1 < -1e-4 || d2 < -1e-4 || d3 < -1e-4;
  const hasPos = d1 > 1e-4 || d2 > 1e-4 || d3 > 1e-4;
  return !(hasNeg && hasPos);
}
