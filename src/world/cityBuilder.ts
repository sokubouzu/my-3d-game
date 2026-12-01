import * as THREE from 'three';
import { getGltfLoader } from '../engine/loaders';
import { CollisionWorld } from './collisionWorld';
import {
  JAPANESE_CITY_PLACEMENTS,
  type CityAssetPlacement,
} from './cityLayout';
import {
  isSharedPbrTexture,
  type SharedPbrTexturePack,
} from './sharedPbrTextures';

export interface CityBuildProgress {
  loadedCount: number;
  totalCount: number;
  failedCount: number;
  colliderCount: number;
}

export interface PlacedAssetFootprint {
  instanceId: string;
  category: CityAssetPlacement['category'];
  cx: number;
  cz: number;
  width: number;
  depth: number;
  rotationY: number;
  groundY: number;
}

export interface CityBuilderHandle {
  group: THREE.Group;
  getSharedTemplate: (
    url: string,
    category?: CityAssetPlacement['category'],
  ) => Promise<THREE.Group>;
  setNightFactor: (factor: number) => void;
  dispose: () => void;
}

const MAX_CONCURRENT_LOADS = 3;
const WINDOW_MATERIAL_PATTERN = /(window|glass|cristal|ventana|vitre|shoji)/i;
const WINDOW_FRAME_EXCLUDE_PATTERN =
  /(frame|mullion|sill|trim|shutter|marco|^ventana$)/i;
const METAL_BUILDING_MATERIAL_PATTERN =
  /(metal|steel|iron|chrome|alum|pipe|bisagra|manilla|barandilla)/i;
const FOLIAGE_BUILDING_MATERIAL_PATTERN = /(grass|cesped|leaf|leaves|foliage)/i;
const WARM_WINDOW_EMISSIVE = new THREE.Color(0xffe8c2);
const UNLIT_EMISSIVE = new THREE.Color(0x000000);

interface TrackedEmissiveMaterial {
  mat: THREE.MeshStandardMaterial;
  kind: 'window' | 'nativeEmissive';
  baseEmissive: THREE.Color;
  baseIntensity: number;
}

/**
 * 1-D: 承認済み GLB アセットをバウンディングボックス自動スケーリング＆接地（Y=0 / 歩道高）で
 * 日本の街区として配置し、簡略化 OBB コリジョンを登録するビルダー。
 */
export function buildJapaneseCity(
  scene: THREE.Scene,
  collisionWorld: CollisionWorld,
  maxAnisotropy: number,
  onProgress?: (progress: CityBuildProgress) => void,
  onVehicleTemplateLoaded?: (root: THREE.Object3D) => void,
  sharedPbr?: SharedPbrTexturePack,
  onAssetPlaced?: (footprint: PlacedAssetFootprint) => void,
): CityBuilderHandle {
  const cityGroup = new THREE.Group();
  cityGroup.name = 'JapaneseCityRoot';
  scene.add(cityGroup);

  const gltfLoader = getGltfLoader();
  const anisotropy = Math.min(4, Math.max(1, maxAnisotropy));

  let isDisposed = false;
  let loadedCount = 0;
  let failedCount = 0;
  const totalCount = JAPANESE_CITY_PLACEMENTS.length;

  // 同一 URL の GLB を重複ダウンロードしないためのテンプレート Promise キャッシュ
  const templatePromises = new Map<string, Promise<THREE.Group>>();
  const loadedTemplates: THREE.Group[] = [];
  const trackedEmissives: TrackedEmissiveMaterial[] = [];
  const trackedMatSet = new Set<THREE.Material>();
  const registeredColliderIds = new Set<string>();
  const registeredSurfaceIds = new Set<string>();
  let currentNightFactor = 0;

  const applyNightFactorToMaterial = (
    entry: TrackedEmissiveMaterial,
    factor: number,
  ): void => {
    if (entry.kind === 'window') {
      if (factor > 0.03) {
        entry.mat.emissive.copy(WARM_WINDOW_EMISSIVE);
        entry.mat.emissiveIntensity = factor * 0.68;
      } else {
        entry.mat.emissive.copy(UNLIT_EMISSIVE);
        entry.mat.emissiveIntensity = 0;
      }
    } else {
      entry.mat.emissive.copy(entry.baseEmissive);
      entry.mat.emissiveIntensity =
        entry.baseIntensity * (0.4 + factor * 1.05);
    }
  };

  const emitProgress = () => {
    if (isDisposed || !onProgress) return;
    onProgress({
      loadedCount,
      totalCount,
      failedCount,
      colliderCount: collisionWorld.getColliderCount(),
    });
  };

  // 1. ロード完了前のすり抜け防止のため、暫定フットプリントのコライダーを事前登録 (Y = 0 基準)
  for (const placement of JAPANESE_CITY_PLACEMENTS) {
    if (placement.hasCollision && placement.placeholderFootprint) {
      const fp = placement.placeholderFootprint;
      collisionWorld.upsertCollider(
        placement.instanceId,
        placement.x,
        placement.z,
        fp.width,
        fp.depth,
        placement.rotationY,
        0,
        fp.height,
      );
      registeredColliderIds.add(placement.instanceId);
    }
  }
  emitProgress();

  // 2. 優先度順にソートして、同時ロード数制限（最大3並列）で非同期ロード＆配置
  const queue = [...JAPANESE_CITY_PLACEMENTS].sort(
    (a, b) => a.priority - b.priority,
  );

  const loadTemplate = (
    url: string,
    category: CityAssetPlacement['category'],
  ): Promise<THREE.Group> => {
    const existing = templatePromises.get(url);
    if (existing) return existing;

    const promise = gltfLoader.loadAsync(url).then((gltf) => {
      const root = gltf.scene;
      const normalizedBuildingMats = new Set<THREE.Material>();
      const sharedArchNormal = sharedPbr?.archConcreteNormalMap ?? null;

      // テクスチャ異方性とミップマップ設定を M1 iPad Air 向けに最適化 & 夜間窓/看板発光対象を収集
      // PHASE 5-G4a: 既存市街地建物GLBの非ガラス・非金属壁面へ共有512px微細バンプと粗さ/反射トーン統一を適用
      root.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh)) return;
        const materials = Array.isArray(obj.material)
          ? obj.material
          : [obj.material];
        for (const mat of materials) {
          if (!mat) continue;
          const stdMat = mat as THREE.MeshStandardMaterial;
          if (stdMat.map) stdMat.map.anisotropy = anisotropy;
          if (stdMat.normalMap) stdMat.normalMap.anisotropy = anisotropy;
          if (stdMat.roughnessMap) stdMat.roughnessMap.anisotropy = anisotropy;

          if (
            (category === 'buildings' || category === 'props') &&
            stdMat instanceof THREE.MeshStandardMaterial
          ) {
            const hasNativeEmissive =
              stdMat.emissiveMap !== null ||
              stdMat.emissive.r + stdMat.emissive.g + stdMat.emissive.b > 0.05;
            const isWindowMat =
              (WINDOW_MATERIAL_PATTERN.test(stdMat.name) ||
                WINDOW_MATERIAL_PATTERN.test(obj.name)) &&
              !WINDOW_FRAME_EXCLUDE_PATTERN.test(stdMat.name);

            if (!trackedMatSet.has(stdMat)) {
              if (hasNativeEmissive) {
                trackedMatSet.add(stdMat);
                const entry: TrackedEmissiveMaterial = {
                  mat: stdMat,
                  kind: 'nativeEmissive',
                  baseEmissive: stdMat.emissive.clone(),
                  baseIntensity: Math.max(0.8, stdMat.emissiveIntensity || 1.0),
                };
                trackedEmissives.push(entry);
                applyNightFactorToMaterial(entry, currentNightFactor);
              } else if (isWindowMat) {
                trackedMatSet.add(stdMat);
                const entry: TrackedEmissiveMaterial = {
                  mat: stdMat,
                  kind: 'window',
                  baseEmissive: UNLIT_EMISSIVE.clone(),
                  baseIntensity: 0,
                };
                trackedEmissives.push(entry);
                applyNightFactorToMaterial(entry, currentNightFactor);
              }
            }

            if (
              category === 'buildings' &&
              !normalizedBuildingMats.has(stdMat)
            ) {
              normalizedBuildingMats.add(stdMat);
              const isTransparentOrCutout =
                stdMat.transparent ||
                stdMat.opacity < 0.95 ||
                stdMat.alphaTest > 0;
              const isMetallic =
                stdMat.metalness >= 0.35 ||
                METAL_BUILDING_MATERIAL_PATTERN.test(stdMat.name);
              const isFoliage = FOLIAGE_BUILDING_MATERIAL_PATTERN.test(
                stdMat.name,
              );

              if (!hasNativeEmissive && !isWindowMat && !isTransparentOrCutout) {
                if (
                  !isMetallic &&
                  !stdMat.normalMap &&
                  !stdMat.roughnessMap
                ) {
                  stdMat.roughness = Math.max(
                    stdMat.roughness,
                    isFoliage ? 0.84 : 0.74,
                  );
                  stdMat.metalness = Math.min(stdMat.metalness, 0.06);
                  stdMat.envMapIntensity = isFoliage ? 0.78 : 0.82;
                  if (!isFoliage && sharedArchNormal) {
                    stdMat.normalMap = sharedArchNormal;
                    stdMat.normalScale.set(0.28, 0.28);
                    stdMat.needsUpdate = true;
                  }
                } else if (!isMetallic) {
                  // 既存の normalMap / roughnessMap を尊重しつつ 3エリア明暗・反射トーンを統一
                  stdMat.envMapIntensity = Math.max(
                    0.75,
                    Math.min(0.90, stdMat.envMapIntensity * 0.85),
                  );
                } else {
                  stdMat.envMapIntensity = Math.min(
                    stdMat.envMapIntensity,
                    0.90,
                  );
                }
              }
            }
          }
        }
      });
      loadedTemplates.push(root);
      if (category === 'vehicles') {
        onVehicleTemplateLoaded?.(root);
      }
      return root;
    });

    templatePromises.set(url, promise);
    return promise;
  };

  const placeInstance = async (placement: CityAssetPlacement): Promise<void> => {
    try {
      const template = await loadTemplate(placement.url, placement.category);
      if (isDisposed) return;

      const instanceModel = template.clone(true);
      normalizeAndAttachModel(
        instanceModel,
        placement,
        cityGroup,
        collisionWorld,
        registeredColliderIds,
        registeredSurfaceIds,
        onAssetPlaced,
      );
      loadedCount += 1;
    } catch (err: unknown) {
      failedCount += 1;
      console.warn(
        `[CityBuilder] Failed to load ${placement.assetId} (${placement.url}):`,
        err,
      );
    } finally {
      emitProgress();
    }
  };

  let nextIndex = 0;
  const runWorker = async (): Promise<void> => {
    while (!isDisposed && nextIndex < queue.length) {
      const current = queue[nextIndex];
      nextIndex += 1;
      await placeInstance(current);
    }
  };

  const workerCount = Math.min(MAX_CONCURRENT_LOADS, queue.length);
  for (let i = 0; i < workerCount; i += 1) {
    void runWorker();
  }

  return {
    group: cityGroup,
    getSharedTemplate: (
      url: string,
      category: CityAssetPlacement['category'] = 'props',
    ) => loadTemplate(url, category),
    setNightFactor: (factor: number) => {
      const clamped = Math.max(0, Math.min(1, factor));
      if (Math.abs(clamped - currentNightFactor) < 0.005) return;
      currentNightFactor = clamped;
      for (let i = 0; i < trackedEmissives.length; i += 1) {
        applyNightFactorToMaterial(trackedEmissives[i], clamped);
      }
    },
    dispose: () => {
      isDisposed = true;
      trackedEmissives.length = 0;
      trackedMatSet.clear();
      for (const id of registeredColliderIds) {
        collisionWorld.removeCollider(id);
      }
      registeredColliderIds.clear();
      for (const id of registeredSurfaceIds) {
        collisionWorld.removeWalkableSurface(id);
      }
      registeredSurfaceIds.clear();
      scene.remove(cityGroup);

      const disposedGeometries = new Set<THREE.BufferGeometry>();
      const disposedMaterials = new Set<THREE.Material>();
      const disposedTextures = new Set<THREE.Texture>();

      const disposeObject = (root: THREE.Object3D) => {
        root.traverse((obj) => {
          if (!(obj instanceof THREE.Mesh)) return;
          if (obj.geometry && !disposedGeometries.has(obj.geometry)) {
            disposedGeometries.add(obj.geometry);
            obj.geometry.dispose();
          }
          const mats = Array.isArray(obj.material)
            ? obj.material
            : [obj.material];
          for (const mat of mats) {
            if (!mat || disposedMaterials.has(mat)) continue;
            disposedMaterials.add(mat);
            const stdMat = mat as THREE.MeshStandardMaterial;
            const maps: Array<THREE.Texture | null | undefined> = [
              stdMat.map,
              stdMat.normalMap,
              stdMat.roughnessMap,
              stdMat.metalnessMap,
              stdMat.emissiveMap,
              stdMat.aoMap,
              stdMat.alphaMap,
            ];
            for (const tex of maps) {
              if (
                tex &&
                !isSharedPbrTexture(tex) &&
                !disposedTextures.has(tex)
              ) {
                disposedTextures.add(tex);
                tex.dispose();
              }
            }
            mat.dispose();
          }
        });
      };

      disposeObject(cityGroup);
      for (const tpl of loadedTemplates) {
        disposeObject(tpl);
      }
      loadedTemplates.length = 0;
      templatePromises.clear();
    },
  };
}

/**
 * 各単体モデルを空の親 THREE.Group (position.y = 0 固定) に包み、
 * 不要ノード除外 → スケール設定 → updateMatrixWorld(true) → Box3 計測 → 接地オフセット適用
 * で埋まりゼロ・浮きゼロ接地を行う。
 * また localColliders 指定時は建物本体・塀など実体構造物のみへ OBB を登録し、敷地内を通行可能化する。
 */
function normalizeAndAttachModel(
  model: THREE.Object3D,
  placement: CityAssetPlacement,
  parentGroup: THREE.Group,
  collisionWorld: CollisionWorld,
  registeredColliderIds: Set<string>,
  registeredSurfaceIds: Set<string>,
  onAssetPlaced?: (footprint: PlacedAssetFootprint) => void,
): void {
  model.position.set(0, 0, 0);
  model.rotation.set(0, 0, 0);
  model.scale.set(1, 1, 1);

  // PHASE 5-Fix1: 不要ノード（白い地面プレート Carretera_Material_0 等）を計測前にクローンから除外
  if (placement.excludeNodeNames && placement.excludeNodeNames.length > 0) {
    const excludeSet = new Set(placement.excludeNodeNames);
    const toRemove: THREE.Object3D[] = [];
    model.traverse((obj) => {
      if (excludeSet.has(obj.name)) {
        toRemove.push(obj);
      }
    });
    for (const node of toRemove) {
      node.parent?.remove(node);
    }
  }

  model.updateMatrixWorld(true);

  const rawBox = new THREE.Box3().setFromObject(model);
  if (rawBox.isEmpty()) {
    collisionWorld.removeCollider(placement.instanceId);
    registeredColliderIds.delete(placement.instanceId);
    return;
  }

  const rawSize = rawBox.getSize(new THREE.Vector3());
  const rawHorizMax = Math.max(rawSize.x, rawSize.z);

  let scale = 1.0;
  if (placement.fitMode === 'height') {
    if (rawSize.y > 0.0001) {
      scale = placement.targetSize / rawSize.y;
    }
  } else {
    if (rawHorizMax > 0.0001) {
      scale = placement.targetSize / rawHorizMax;
    }
  }

  // フットプリント上限でクランプ
  if (rawHorizMax > 0.0001 && rawHorizMax * scale > placement.maxFootprint) {
    scale = placement.maxFootprint / rawHorizMax;
  }

  if (!Number.isFinite(scale) || scale <= 0) {
    scale = 1.0;
  }

  // スケール適用後に必ず updateMatrixWorld(true) を実行してからワールド座標の Box3 を計測
  model.scale.setScalar(scale);
  model.updateMatrixWorld(true);

  const scaledBox = new THREE.Box3().setFromObject(model);
  const scaledCenter = scaledBox.getCenter(new THREE.Vector3());
  const scaledSize = scaledBox.getSize(new THREE.Vector3());

  // 水平中心を原点揃え、rawGroundY 指定時は地下基礎を除いた実地面基準で厳密接地
  const targetGroundY = placement.groundSurfaceY ?? 0;
  const modelPosY =
    placement.rawGroundY !== undefined
      ? targetGroundY - placement.rawGroundY * scale
      : targetGroundY - scaledBox.min.y;
  model.position.set(-scaledCenter.x, modelPosY, -scaledCenter.z);
  model.updateMatrixWorld(true);

  // シャドウ設定
  model.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    obj.castShadow = placement.castShadow;
    obj.receiveShadow = true;
  });

  // 空の親 THREE.Group に包んで配置 (親 Group の position.y は必ず 0 に固定)
  const wrapper = new THREE.Group();
  wrapper.name = placement.instanceId;
  wrapper.position.set(placement.x, 0, placement.z);
  wrapper.rotation.y = placement.rotationY;
  wrapper.add(model);
  parentGroup.add(wrapper);

  // 配置後のワールド座標 Box3 を最終チェック (min.y > 0.5 の浮遊オブジェクトは配置から削除)
  wrapper.updateMatrixWorld(true);
  const finalWorldBox = new THREE.Box3().setFromObject(wrapper);
  if (finalWorldBox.isEmpty() || finalWorldBox.min.y > 0.5) {
    console.warn(
      `[CityBuilder] Removed floating/invalid object ${placement.instanceId} (min.y=${finalWorldBox.min.y.toFixed(3)})`,
    );
    parentGroup.remove(wrapper);
    collisionWorld.removeCollider(placement.instanceId);
    registeredColliderIds.delete(placement.instanceId);
    return;
  }

  // 修正後の実測サイズで OBB コライダーを完全同期
  let primaryCx = placement.x;
  let primaryCz = placement.z;
  let primaryW = scaledSize.x;
  let primaryD = scaledSize.z;
  const cosY = Math.cos(placement.rotationY);
  const sinY = Math.sin(placement.rotationY);

  if (placement.hasCollision) {
    if (placement.localColliders && placement.localColliders.length > 0) {
      // 暫定1ボックスコライダーを外し、建物本体・塀のみの分割構造 OBB へ差し替え
      collisionWorld.removeCollider(placement.instanceId);
      registeredColliderIds.delete(placement.instanceId);

      const minColY = Math.max(0, targetGroundY - 0.1);

      for (let i = 0; i < placement.localColliders.length; i += 1) {
        const lc = placement.localColliders[i];
        const rcx = (lc.minX + lc.maxX) * 0.5;
        const rcz = (lc.minZ + lc.maxZ) * 0.5;
        const lx = rcx * scale - scaledCenter.x;
        const lz = rcz * scale - scaledCenter.z;
        const wx = placement.x + lx * cosY + lz * sinY;
        const wz = placement.z - lx * sinY + lz * cosY;
        const w = Math.max(0.25, (lc.maxX - lc.minX) * scale);
        const d = Math.max(0.25, (lc.maxZ - lc.minZ) * scale);
        const maxColY =
          lc.maxY !== undefined
            ? Math.max(0.5, lc.maxY * scale + modelPosY)
            : Math.max(0.5, finalWorldBox.max.y);
        const subId = `${placement.instanceId}__${lc.suffix}`;
        collisionWorld.upsertCollider(
          subId,
          wx,
          wz,
          w,
          d,
          placement.rotationY,
          minColY,
          maxColY,
          lc.vehicleOnly === true,
        );
        registeredColliderIds.add(subId);

        if (i === 0) {
          primaryCx = wx;
          primaryCz = wz;
          primaryW = w;
          primaryD = d;
        }
      }
    } else {
      const shrink = placement.colliderShrink ?? 0.92;
      collisionWorld.upsertCollider(
        placement.instanceId,
        placement.x,
        placement.z,
        Math.max(0.4, scaledSize.x * shrink),
        Math.max(0.4, scaledSize.z * shrink),
        placement.rotationY,
        0,
        Math.max(0.5, finalWorldBox.max.y),
      );
      registeredColliderIds.add(placement.instanceId);
    }
  }

  // PHASE 5-FIX4b: 敷地床・玄関ポーチ・外階段スロープの実測歩行可能サーフェスを登録
  if (placement.walkableSurfaces && placement.walkableSurfaces.length > 0) {
    for (let i = 0; i < placement.walkableSurfaces.length; i += 1) {
      const ws = placement.walkableSurfaces[i];
      const rcx = (ws.minX + ws.maxX) * 0.5;
      const rcz = (ws.minZ + ws.maxZ) * 0.5;
      const lx = rcx * scale - scaledCenter.x;
      const lz = rcz * scale - scaledCenter.z;
      const wx = placement.x + lx * cosY + lz * sinY;
      const wz = placement.z - lx * sinY + lz * cosY;
      const w = Math.max(0.15, (ws.maxX - ws.minX) * scale);
      const d = Math.max(0.15, (ws.maxZ - ws.minZ) * scale);
      const startY = ws.startY * scale + modelPosY;
      const endY = ws.endY * scale + modelPosY;
      const surfId = `${placement.instanceId}__surf_${ws.suffix}`;
      collisionWorld.upsertWalkableSurface(
        surfId,
        wx,
        wz,
        w,
        d,
        placement.rotationY,
        ws.slopeAxis,
        startY,
        endY,
        ws.allowVehicle === true,
      );
      registeredSurfaceIds.add(surfId);
    }
  }

  onAssetPlaced?.({
    instanceId: placement.instanceId,
    category: placement.category,
    cx: primaryCx,
    cz: primaryCz,
    width: primaryW,
    depth: primaryD,
    rotationY: placement.rotationY,
    groundY: targetGroundY,
  });
}
