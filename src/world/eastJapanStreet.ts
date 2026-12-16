import * as THREE from 'three';
import { getGltfLoader } from '../engine/loaders';
import { CITY_METRICS, type CollisionWorld } from './collisionWorld';
import {
  buildGuardrailInstancedMeshes,
  type GuardrailSegmentSpec,
} from './infraGeometry';
import {
  registerGuardrailImpactProps,
  type PropImpactSystem,
} from './propImpactSystem';
import {
  isSharedPbrTexture,
  type SharedPbrTexturePack,
} from './sharedPbrTextures';
import { createRadialGlowTexture } from './streetLights';

export interface EastJapanStreetMinimapRect {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  height: number;
  isWallOnly: boolean;
}

export interface EastJapanStreetOptions {
  sharedPbr?: SharedPbrTexturePack;
  propImpactSystem?: PropImpactSystem;
  onRoadMaterialReady?: (mat: THREE.MeshStandardMaterial) => void;
  onVegetationMaterialReady?: (mat: THREE.MeshStandardMaterial) => void;
  onLoaded?: (summary: {
    buildingColliders: number;
    wallColliders: number;
    poleColliders: number;
    totalColliders: number;
  }) => void;
}

export interface EastJapanStreetHandle {
  group: THREE.Group;
  setNightFactor: (factor: number) => void;
  getMinimapBuildings: () => readonly EastJapanStreetMinimapRect[];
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

interface ExtractedColliderRect {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  maxY: number;
  isWallOnly: boolean;
}

interface PoleBase {
  x: number;
  z: number;
  maxY: number;
  horizSpan: number;
  mesh: THREE.Object3D;
}

interface LampHeadPos {
  x: number;
  y: number;
  z: number;
  mesh: THREE.Object3D;
}

const EAST_JAPAN_STREET_GLB_URL =
  './assets/buildings/optimized/japan_street_opt.glb';

const UNLIT_COLOR = new THREE.Color(0x000000);
const WARM_STOREFRONT_EMISSIVE = new THREE.Color(0xffbe72);
const WARM_OLD_BUILDING_EMISSIVE = new THREE.Color(0xffc784);
const LANTERN_RED_EMISSIVE = new THREE.Color(0xff5a36);
const LANTERN_WARM_EMISSIVE = new THREE.Color(0xffd288);
const SIGN_GLOW_COLOR = new THREE.Color(0xffe9bf);
const REFLECTOR_EMISSIVE = new THREE.Color(0xffb830);

const ENCLOSED_BUILDING_MATERIALS = new Set([
  'building_01',
  'building_04',
  'building_05',
  'building_07',
  'building_12',
  'old_building',
]);

const WALL_STRUCTURE_MATERIALS = new Set([
  'wall_03',
  'wall_06',
  'wall_1',
  'wall_14',
]);

/**
 * PHASE 5-G3b: 東側「日本商店街エリア」(japan_street_opt.glb) 等身大拡張モジュール。
 *
 * 設計ポイント:
 * - 既存外周東T字交差点 (+134, 0) 外縁 X=+142.0 から東へ直進延伸する接続道路（X: +142 -> +171.6）
 *   および西側連絡通り（X≈+161.5, Z∈[-80.5, +31.8]）を敷設し、段差・隙間ゼロで日本商店街エリアへシームレス接続。
 * - 事前最適化済み GLB（17枚テクスチャ<=512px / VRAM約18.0MB / 等身大1.65倍 / Street Y=+0.004m厳密接地 /
 *   Building_07接地補正 / Leaves alphaMode=MASK）を castShadow = false 徹底で読み込み、M1 iPad Air 60FPS を維持。
 * - 34メッシュ（108ノード）を路面 (Street)・植生 (Leaves)・建物 (Building_01..12, Old_Building)・
 *   塀 (wall_03/06/1/14)・電柱/街灯 (port) へ厳密判別し、建物・塀・電柱根元のみ軽量 AABB/OBB 衝突＆
 *   カメラ遮蔽レイキャストを生成（商店街メイン通り・接続道路・南北横通り・中庭入口は一切引っかかりゼロ）。
 * - 既存の昼夜切替（夕方・夜の店舗ファサード温色点灯・電柱街灯11基ライトプール・提灯＆袖看板・代表暖色光源）
 *   および天候（雨天の路面濡れ・植生湿り・霧）と自然に調和。
 */
export function buildEastJapanStreet(
  scene: THREE.Scene,
  collisionWorld: CollisionWorld,
  asphaltMaterial: THREE.MeshStandardMaterial,
  pavementMaterial: THREE.MeshStandardMaterial,
  maxAnisotropy: number,
  options: EastJapanStreetOptions = {},
): EastJapanStreetHandle {
  const root = new THREE.Group();
  root.name = 'Phase5G3bEastJapanStreet';
  scene.add(root);

  const metrics = CITY_METRICS.eastJapanStreet;
  const aniso = Math.min(4, Math.max(1, maxAnisotropy));

  let isDisposed = false;
  let loaded = false;
  let currentNightFactor = 0;
  let buildingColliderCount = 0;

  const colliderIds: string[] = [];
  const ownedGeometries: THREE.BufferGeometry[] = [];
  const ownedMaterials: THREE.Material[] = [];
  const ownedTextures: THREE.Texture[] = [];
  const ownedInstancedMeshes: THREE.InstancedMesh[] = [];
  const loadedRoots: THREE.Object3D[] = [];
  const trackedEmissives: TrackedEmissive[] = [];
  const trackedMatSet = new Set<THREE.Material>();
  const minimapBuildings: EastJapanStreetMinimapRect[] = [];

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
  // 1. 東側拡張エリア基礎地面スカート（地面の切れ目・虚空の完全防止、1DC）
  // =========================================================================
  const skirtMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x3b4046,
      roughness: 0.94,
      metalness: 0.02,
      fog: true,
    }),
  );
  const skirtGeo = trackGeo(new THREE.PlaneGeometry(188, 360));
  const skirtMesh = new THREE.Mesh(skirtGeo, skirtMat);
  skirtMesh.name = 'EastJapanStreetGroundSkirt';
  skirtMesh.rotation.x = -Math.PI / 2;
  // 既存 outskirtsMesh (X ∈ [-180, +180], Y=-0.018) と X=176..180 で 4m 重ねて隙間ゼロを保証（Y=-0.024 で Zファイティング回避）
  skirtMesh.position.set(270, -0.024, 0);
  skirtMesh.castShadow = false;
  skirtMesh.receiveShadow = true;
  root.add(skirtMesh);

  // =========================================================================
  // 2. シームレス接続道路＆西側連絡通り＆商店街入口アプローチ設備
  // =========================================================================
  buildEastConnectorAndFrontage(
    root,
    asphaltMaterial,
    pavementMaterial,
    trackGeo,
    trackMat,
    ownedInstancedMeshes,
    registerCollider,
    trackEmissive,
    options.sharedPbr,
    options.propImpactSystem,
  );

  // =========================================================================
  // 3. 商店街メイン通り 提灯＆袖看板（夕方・夜の温かみある商店街演出、軽量 InstancedMesh）
  // =========================================================================
  buildShotengaiNightDecor(
    root,
    aniso,
    trackGeo,
    trackMat,
    trackTex,
    ownedInstancedMeshes,
    trackEmissive,
    nightOnlyObjects,
    nightOpacityMats,
  );

  // 商店街中央交差点の代表暖色光源（1基のみ・castShadow = false で軽量）
  const shotengaiLight = new THREE.PointLight(0xffcb88, 0, 48, 1.45);
  shotengaiLight.position.set(metrics.mainStreetCenterX, 6.2, 0);
  shotengaiLight.castShadow = false;
  root.add(shotengaiLight);

  // =========================================================================
  // 4. 最適化済み日本商店街 GLB の非同期ロード＆ノード分類＆衝突/夜間/天候連動
  // =========================================================================
  const loadEastJapanStreetGlb = async (): Promise<void> => {
    try {
      const gltf = await getGltfLoader().loadAsync(EAST_JAPAN_STREET_GLB_URL);
      if (isDisposed) return;

      const model = gltf.scene;
      loadedRoots.push(model);

      // 等身大配置ピボット: origin = (+192.0, 0, -4.31), rotationY = 0
      // 元 GLB は JapanStreetRootNormalized (scale=1.65, Y=+0.03667) 済みで、
      // 中央西口通り (Z_norm≈+4.31) がワールド Z=0 へ一直線に一致する
      const pivot = new THREE.Group();
      pivot.name = 'JapanStreetOptPivot';
      pivot.position.set(metrics.originX, 0, metrics.originZ);
      pivot.rotation.y = metrics.rotationY;
      pivot.add(model);
      root.add(pivot);
      pivot.updateMatrixWorld(true);

      // 4-A. マテリアル正規化（PHASE 5-G4a: 金属度100%バグ修正）・昼夜発光登録・天候連動
      //      天候システム登録 (onRoadMaterialReady / onVegetationMaterialReady) より必ず前に完了させる
      const normalizedMats = new Set<THREE.MeshStandardMaterial>();
      const seenRoadMats = new Set<THREE.MeshStandardMaterial>();
      const seenVegMats = new Set<THREE.MeshStandardMaterial>();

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
          const hasMetalRoughTex =
            mat.metalnessMap !== null || mat.roughnessMap !== null;

          if (mn === 'street') {
            // 金属度100%バグ修正 → 雨天濡れ基準値として天候システムへ登録
            if (!hasMetalRoughTex) {
              mat.metalness = 0.04;
              mat.roughness = 0.82;
            } else {
              mat.metalness = Math.min(mat.metalness, 0.06);
              mat.roughness = Math.max(mat.roughness, 0.82);
            }
            mat.envMapIntensity = 0.85;
            mat.emissive.copy(UNLIT_COLOR);
            mat.emissiveIntensity = 0;
            if (!seenRoadMats.has(mat)) {
              seenRoadMats.add(mat);
              options.onRoadMaterialReady?.(mat);
            }
          } else if (mn === 'leaves') {
            // 植生は非金属・自然なマット質感へ正規化してから天候システムへ登録
            mat.alphaTest = 0.38;
            mat.transparent = false;
            if (!hasMetalRoughTex) {
              mat.metalness = 0.02;
              mat.roughness = 0.78;
            } else {
              mat.metalness = Math.min(mat.metalness, 0.04);
              mat.roughness = Math.max(mat.roughness, 0.78);
            }
            mat.envMapIntensity = 0.82;
            mat.emissive.copy(UNLIT_COLOR);
            mat.emissiveIntensity = 0;
            if (!seenVegMats.has(mat)) {
              seenVegMats.add(mat);
              options.onVegetationMaterialReady?.(mat);
            }
          } else if (ENCLOSED_BUILDING_MATERIALS.has(mn)) {
            const isOld = mn === 'old_building';
            if (!hasMetalRoughTex) {
              mat.metalness = isOld ? 0.03 : 0.04;
              mat.roughness = isOld ? 0.88 : 0.84;
            } else {
              mat.metalness = Math.min(mat.metalness, 0.06);
              mat.roughness = Math.max(mat.roughness, 0.80);
            }
            mat.envMapIntensity = isOld ? 0.80 : 0.83;

            // PHASE 5-FIX4a: 外壁全体が黄色く光らないよう、共有 512px 窓専用エミッシブマスクを適用
            const windowMask = options.sharedPbr?.buildingWindowEmissiveMap;
            if (!mat.emissiveMap && windowMask) {
              mat.emissiveMap = windowMask;
              mat.needsUpdate = true;
            }
            if (mat.emissiveMap) {
              const glowColor = isOld
                ? WARM_OLD_BUILDING_EMISSIVE
                : WARM_STOREFRONT_EMISSIVE;
              const nightStrength =
                mn === 'building_01' || mn === 'building_04' || mn === 'building_05'
                  ? 0.54
                  : isOld
                    ? 0.38
                    : 0.46;
              trackEmissive(mat, glowColor, 0.0, nightStrength);
            } else {
              mat.emissive.copy(UNLIT_COLOR);
              mat.emissiveIntensity = 0;
            }
          } else if (WALL_STRUCTURE_MATERIALS.has(mn)) {
            if (!hasMetalRoughTex) {
              mat.metalness = 0.03;
              mat.roughness = 0.88;
            } else {
              mat.metalness = Math.min(mat.metalness, 0.06);
              mat.roughness = Math.max(mat.roughness, 0.84);
            }
            mat.envMapIntensity = 0.80;
            mat.emissive.copy(UNLIT_COLOR);
            mat.emissiveIntensity = 0;
          } else {
            // 電柱 (port) 等のその他マテリアル：mrTex なしは非金属正規化、夜間無発光維持
            if (!hasMetalRoughTex) {
              mat.metalness = 0.05;
              mat.roughness = 0.84;
            }
            mat.envMapIntensity = 0.86;
            mat.emissive.copy(UNLIT_COLOR);
            mat.emissiveIntensity = 0;
          }
        }
      });

      // 4-B. ノード分類（建物群・塀・電柱＆街灯アーム・路面/植生除外）
      const enclosedBuildingMeshes: THREE.Mesh[] = [];
      const wallMeshes: THREE.Mesh[] = [];
      const poleBases: PoleBase[] = [];
      const lampHeads: LampHeadPos[] = [];

      const tempBox = new THREE.Box3();
      const tempPos = new THREE.Vector3();

      model.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh) || !obj.geometry) return;
        const primaryMat = Array.isArray(obj.material)
          ? obj.material[0]
          : obj.material;
        const matName = (primaryMat?.name ?? '').toLowerCase();

        // 路面 (Street) および 植生 (Leaves) は一切コリジョンを生成しない
        if (matName === 'street' || matName === 'leaves') {
          return;
        }

        if (matName === 'port') {
          tempBox.setFromObject(obj);
          if (tempBox.isEmpty()) return;
          if (tempBox.min.y < 1.0) {
            // 接地している電柱本体（7本）：地上1.5m以下の柱根元のみ抽出して極小OBB化（上空電線には当たり判定を作らない）
            const posAttr = obj.geometry.getAttribute('position');
            if (posAttr) {
              let bxMin = Infinity;
              let bxMax = -Infinity;
              let bzMin = Infinity;
              let bzMax = -Infinity;
              for (let vi = 0; vi < posAttr.count; vi += 1) {
                tempPos.fromBufferAttribute(posAttr, vi).applyMatrix4(obj.matrixWorld);
                if (tempPos.y <= 1.6) {
                  if (tempPos.x < bxMin) bxMin = tempPos.x;
                  if (tempPos.x > bxMax) bxMax = tempPos.x;
                  if (tempPos.z < bzMin) bzMin = tempPos.z;
                  if (tempPos.z > bzMax) bzMax = tempPos.z;
                }
              }
              if (bxMin <= bxMax && bzMin <= bzMax) {
                poleBases.push({
                  x: (bxMin + bxMax) * 0.5,
                  z: (bzMin + bzMax) * 0.5,
                  maxY: Math.max(8.0, tempBox.max.y),
                  horizSpan: Math.max(
                    tempBox.max.x - tempBox.min.x,
                    tempBox.max.z - tempBox.min.z,
                  ),
                  mesh: obj,
                });
              }
            }
          } else if (tempBox.min.y >= 4.0) {
            // 高所の街灯アーム（11基）：当たり判定なし、夜間街灯光源位置を自動記録
            lampHeads.push({
              x: (tempBox.min.x + tempBox.max.x) * 0.5,
              y: tempBox.min.y + 0.12,
              z: (tempBox.min.z + tempBox.max.z) * 0.5,
              mesh: obj,
            });
          }
          return;
        }

        if (ENCLOSED_BUILDING_MATERIALS.has(matName)) {
          enclosedBuildingMeshes.push(obj);
          return;
        }

        if (WALL_STRUCTURE_MATERIALS.has(matName)) {
          wallMeshes.push(obj);
        }
      });

      // 4-C. 建物本体＆塀のみの軽量 AABB 衝突判定・カメラ遮蔽・ミニマップ輪郭を自動生成
      const extractedRects = extractShotengaiColliders(
        enclosedBuildingMeshes,
        wallMeshes,
      );

      buildingColliderCount = 0;
      let wallColliderCount = 0;
      minimapBuildings.length = 0;

      for (let i = 0; i < extractedRects.length; i += 1) {
        const r = extractedRects[i];
        const w = r.maxX - r.minX;
        const d = r.maxZ - r.minZ;
        if (w < 0.45 || d < 0.45) continue;

        const cx = (r.minX + r.maxX) * 0.5;
        const cz = (r.minZ + r.maxZ) * 0.5;
        const maxY = Math.max(r.isWallOnly ? 2.8 : 4.2, r.maxY);

        registerCollider(
          r.isWallOnly ? `ejs_wall_${i}` : `ejs_bldg_${i}`,
          cx,
          cz,
          w,
          d,
          0,
          0.0,
          maxY,
        );

        if (r.isWallOnly) {
          wallColliderCount += 1;
        } else {
          buildingColliderCount += 1;
        }

        // ミニマップ描画用（建物本体＋主要外周ブロック輪郭）
        if (!r.isWallOnly && (w * d >= 4.0 || maxY >= 4.0)) {
          minimapBuildings.push({
            minX: r.minX,
            maxX: r.maxX,
            minZ: r.minZ,
            maxZ: r.maxZ,
            height: maxY,
            isWallOnly: false,
          });
        } else if (r.isWallOnly && Math.max(w, d) >= 6.0) {
          minimapBuildings.push({
            minX: r.minX,
            maxX: r.maxX,
            minZ: r.minZ,
            maxZ: r.maxZ,
            height: maxY,
            isWallOnly: true,
          });
        }
      }

      // 4-D. 電柱根元（7本）の細い柱 OBB コライダー登録
      let poleColliderCount = 0;
      for (let i = 0; i < poleBases.length; i += 1) {
        const p = poleBases[i];
        registerCollider(
          `ejs_pole_${i}`,
          p.x,
          p.z,
          0.48,
          0.48,
          0,
          0.0,
          p.maxY,
        );
        poleColliderCount += 1;
      }

      // 4-E. 電柱街灯アーム（11基）の夜間灯具ハロー＆路面ライトプール (1DC InstancedMesh)
      let poleNightLights: {
        poolInst: THREE.InstancedMesh;
        haloSprites: THREE.Sprite[];
      } | null = null;
      if (lampHeads.length > 0) {
        poleNightLights = buildShotengaiPoleNightLights(
          root,
          lampHeads,
          trackGeo,
          trackMat,
          trackTex,
          ownedInstancedMeshes,
          nightOnlyObjects,
          nightOpacityMats,
        );
      }

      if (options.propImpactSystem) {
        const attachedLampIndicesByPole: number[][] = poleBases.map(() => []);
        for (let li = 0; li < lampHeads.length; li += 1) {
          const lh = lampHeads[li];
          let bestIdx = -1;
          let bestDistSq = 2.5 * 2.5;
          for (let pi = 0; pi < poleBases.length; pi += 1) {
            const dx = lh.x - poleBases[pi].x;
            const dz = lh.z - poleBases[pi].z;
            const dSq = dx * dx + dz * dz;
            if (dSq <= bestDistSq) {
              bestDistSq = dSq;
              bestIdx = pi;
            }
          }
          if (bestIdx >= 0 && poleBases[bestIdx].horizSpan <= 3.5) {
            attachedLampIndicesByPole[bestIdx].push(li);
          }
        }

        for (let i = 0; i < poleBases.length; i += 1) {
          const p = poleBases[i];
          if (p.horizSpan > 3.5) continue;

          const objectParts: Array<{ object: THREE.Object3D }> = [
            { object: p.mesh },
          ];
          const instancedParts: Array<{
            mesh: THREE.InstancedMesh;
            index: number;
            hideWhenFallen: true;
          }> = [];
          const spriteParts: Array<{
            sprite: THREE.Sprite;
            fadeWhenFallen: true;
          }> = [];

          for (const li of attachedLampIndicesByPole[i]) {
            objectParts.push({ object: lampHeads[li].mesh });
            if (poleNightLights) {
              instancedParts.push({
                mesh: poleNightLights.poolInst,
                index: li,
                hideWhenFallen: true,
              });
              const sprite = poleNightLights.haloSprites[li];
              if (sprite) {
                spriteParts.push({ sprite, fadeWhenFallen: true });
              }
            }
          }

          options.propImpactSystem.registerProp({
            colliderId: `ejs_pole_${i}`,
            category: 'pole',
            tier: 'heavy',
            kind: 'pole_fall',
            pivotX: p.x,
            pivotY: 0,
            pivotZ: p.z,
            heightMeters: p.maxY,
            objectParts,
            instancedParts:
              instancedParts.length > 0 ? instancedParts : undefined,
            spriteParts: spriteParts.length > 0 ? spriteParts : undefined,
          });
        }
      }

      loaded = true;
      applyNightState(currentNightFactor);

      options.onLoaded?.({
        buildingColliders: buildingColliderCount,
        wallColliders: wallColliderCount,
        poleColliders: poleColliderCount,
        totalColliders: colliderIds.length,
      });
    } catch (err: unknown) {
      console.warn('[EastJapanStreet] Failed to load japan_street_opt.glb:', err);
    }
  };

  void loadEastJapanStreetGlb();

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
    shotengaiLight.intensity = clamped * 28;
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
// 1. 接続道路＆西側連絡通り構築（外周東T字交差点 (+134,0) -> 日本商店街 (+171.6,0)）
// ===========================================================================

function buildEastConnectorAndFrontage(
  parent: THREE.Group,
  asphaltMaterial: THREE.MeshStandardMaterial,
  pavementMaterial: THREE.MeshStandardMaterial,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  trackMat: <T extends THREE.Material>(m: T) => T,
  ownedInstancedMeshes: THREE.InstancedMesh[],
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
  sharedPbr?: SharedPbrTexturePack,
  propImpactSystem?: PropImpactSystem,
): void {
  const m = CITY_METRICS.eastJapanStreet;
  const xWest = m.connectorStartX; // +142.0 (外周東道路外縁と厳密接続)
  const xEast = m.connectorEndX; // +171.6 (商店街西口 Street X=+171.08 へ0.5mラップし隙間ゼロ)
  const halfWest = CITY_METRICS.roadHalfWidth; // 6.0m (既存幹線幅 12m)
  const halfEast = m.connectorHalfWidth; // 4.2m (商店街西口通り幅 8.4m)

  // 1-A. アスファルト接続車道（幅12m -> 幅8.4m へ滑らかに接続、共有 asphaltMaterial 使用）
  const roadGeo = trackGeo(
    createTaperedRoadGeometry(xWest, xEast, halfWest, halfEast, 0.006, 1 / 160),
  );
  const roadMesh = new THREE.Mesh(roadGeo, asphaltMaterial);
  roadMesh.name = 'EastConnectorAsphalt';
  roadMesh.castShadow = false;
  roadMesh.receiveShadow = true;
  parent.add(roadMesh);

  // 1-B. 接続道路両脇の歩道帯（X=+146.0 .. +170.5, Y=+0.003、既存外周外側歩道と段差ゼロ接続）
  const swXWest = 146.0;
  const swXEast = 170.5;
  const swLen = swXEast - swXWest;
  const swCx = (swXWest + swXEast) * 0.5;
  const swWidth = 2.8;
  const swGeo = trackGeo(new THREE.PlaneGeometry(swLen, swWidth));
  swGeo.rotateX(-Math.PI / 2);
  const uv = swGeo.attributes.uv;
  for (let i = 0; i < uv.count; i += 1) {
    uv.setXY(i, uv.getX(i) * (swLen / 4.2), uv.getY(i) * (swWidth / 4.2));
  }
  for (const side of [-1, 1] as const) {
    const sw = new THREE.Mesh(swGeo, pavementMaterial);
    sw.name = side < 0 ? 'EastConnectorSidewalkN' : 'EastConnectorSidewalkS';
    sw.position.set(swCx, 0.003, side * (halfEast + swWidth * 0.5 + 0.55));
    sw.castShadow = false;
    sw.receiveShadow = true;
    parent.add(sw);
  }

  // 1-C. 商店街西側連絡通り（X∈[+157.25, +166.0], Z∈[-80.6, +31.9], Y=+0.004）
  //      北横通り・中央接続道路・南横通りを一体化し、車でも徒歩でもぐるりと循環可能にする
  const fMinZ = m.northCrossZ - m.northCrossHalfWidth - 0.1; // -80.62
  const fMaxZ = m.southCrossZ + m.southCrossHalfWidth + 0.1; // +31.94
  const fLen = fMaxZ - fMinZ;
  const fW = m.frontageHalfWidth * 2 + 0.4; // 8.9m (東端 +166.0 で南北横通り西端 +165.5 へラップ)
  const frontageGeo = trackGeo(new THREE.PlaneGeometry(fW, fLen));
  frontageGeo.rotateX(-Math.PI / 2);
  const fUv = frontageGeo.attributes.uv;
  for (let i = 0; i < fUv.count; i += 1) {
    fUv.setXY(i, fUv.getX(i) * (fW / 14), fUv.getY(i) * (fLen / 14));
  }
  const frontageMesh = new THREE.Mesh(frontageGeo, asphaltMaterial);
  frontageMesh.name = 'EastShotengaiWestFrontageRoad';
  frontageMesh.position.set(m.frontageCenterX + 0.15, 0.004, (fMinZ + fMaxZ) * 0.5);
  frontageMesh.castShadow = false;
  frontageMesh.receiveShadow = true;
  parent.add(frontageMesh);

  // 1-D. 道路標示（日本式白破線中央線・白外側線・外周東交差点東側横断歩道、PHASE 5-G4a 共有256px擦れペイント）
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
  const markY = 0.018;

  // 白破線中央線（X = +147.2 .. +169.5）
  const dashCount = 4;
  const dashGeo = trackGeo(new THREE.PlaneGeometry(3.2, 0.16));
  dashGeo.rotateX(-Math.PI / 2);
  const dashInst = new THREE.InstancedMesh(dashGeo, whiteMarkMat, dashCount);
  dashInst.castShadow = false;
  dashInst.receiveShadow = true;
  dashInst.frustumCulled = false;
  const dummy = new THREE.Object3D();
  for (let i = 0; i < dashCount; i += 1) {
    dummy.position.set(149.2 + i * 5.8, markY, 0);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    dashInst.setMatrixAt(i, dummy.matrix);
  }
  dashInst.instanceMatrix.needsUpdate = true;
  ownedInstancedMeshes.push(dashInst);
  parent.add(dashInst);

  // 両側の車道外側白実線（テーパー追従）
  const edgeStart = 146.5;
  const edgeEnd = xEast - 0.4;
  const edgeLen = Math.hypot(edgeEnd - edgeStart, halfWest - halfEast);
  const edgeMidX = (edgeStart + edgeEnd) * 0.5;
  const edgeMidZ = (halfWest + halfEast) * 0.5 - 0.3;
  const edgeAngle = Math.atan2(halfEast - halfWest, edgeEnd - edgeStart);
  const edgeLineGeo = trackGeo(new THREE.PlaneGeometry(edgeLen, 0.16));
  edgeLineGeo.rotateX(-Math.PI / 2);
  for (const side of [-1, 1] as const) {
    const edgeLine = new THREE.Mesh(edgeLineGeo, whiteMarkMat);
    edgeLine.position.set(edgeMidX, markY, side * edgeMidZ);
    edgeLine.rotation.y = -side * edgeAngle;
    edgeLine.castShadow = false;
    edgeLine.receiveShadow = true;
    parent.add(edgeLine);
  }

  // 外周東交差点 東側横断歩道（X = +144.4）
  const stripeCount = 8;
  const stripeSpan = halfWest * 2 - 1.4;
  const stripeStep = stripeSpan / stripeCount;
  const cwGeo = trackGeo(new THREE.PlaneGeometry(2.6, 0.5));
  cwGeo.rotateX(-Math.PI / 2);
  const cwInst = new THREE.InstancedMesh(cwGeo, whiteMarkMat, stripeCount);
  cwInst.castShadow = false;
  cwInst.receiveShadow = true;
  cwInst.frustumCulled = false;
  for (let i = 0; i < stripeCount; i += 1) {
    const off = -stripeSpan * 0.5 + (i + 0.5) * stripeStep;
    dummy.position.set(144.4, markY, off);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    cwInst.setMatrixAt(i, dummy.matrix);
  }
  cwInst.instanceMatrix.needsUpdate = true;
  ownedInstancedMeshes.push(cwInst);
  parent.add(cwInst);

  // 1-E. 接続アプローチ用ガードレール（X = +147.8 .. +155.4、西側連絡通り X=+157.25 の手前まで）
  // PHASE 5-G4c: W型波型断面＋丸み袖ビーム＋共有PBR InstancedMesh (4DC, castShadow=false)、既存 OBB 完全維持
  const railLen = 7.6; // X = +147.8 .. +155.4
  const railMidX = 151.6;
  const eastRailSegments: GuardrailSegmentSpec[] = [];

  for (const side of [-1, 1] as const) {
    const id = side < 0 ? 'ejs_conn_guardrail_n' : 'ejs_conn_guardrail_s';
    const rz = side * 6.05;
    eastRailSegments.push({
      id,
      x0: 147.8,
      y0: 0,
      z0: rz,
      x1: 155.4,
      y1: 0,
      z1: rz,
      postSpacing: 2.5,
      hasReflector: true,
      reflectorStep: 1,
    });
    registerCollider(
      id,
      railMidX,
      rz,
      railLen + 0.2,
      0.34,
      0,
      0,
      0.85,
    );
  }

  const eastGuardrails = buildGuardrailInstancedMeshes(
    parent,
    eastRailSegments,
    sharedPbr,
    trackGeo,
    trackMat,
    ownedInstancedMeshes,
    {
      namePrefix: 'EastConnGuardrail',
      postColorHex: 0x76808b,
    },
  );
  trackEmissive(eastGuardrails.reflectorMat, REFLECTOR_EMISSIVE, 0.05, 0.85);
  registerGuardrailImpactProps(propImpactSystem, eastGuardrails, 'heavy');

  // 1-F. 接続アプローチ街灯2基（X = +153.5, Z = ±6.75）
  // PHASE 5-G4c: 描画は StreetLightSystem の全38基統合 InstancedMesh (4DC) へ一元化し、
  // ここでは既存 OBB コライダー登録のみをそのまま維持する。
  // PHASE 5-FIX4b: 実寸支柱径（StreetLightSystem ベースフランジ径 0.30m）に合わせて 0.52m -> 0.28m へ適正化
  for (const side of [-1, 1] as const) {
    const lx = 153.5;
    const lz = side * 6.75;
    registerCollider(
      side < 0 ? 'ejs_conn_lamp_n' : 'ejs_conn_lamp_s',
      lx,
      lz,
      0.28,
      0.28,
      0,
      0,
      6.2,
    );
  }
}

function createTaperedRoadGeometry(
  xA: number,
  xB: number,
  halfA: number,
  halfB: number,
  y: number,
  uvScale: number,
): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  const positions = new Float32Array([
    xA, y, -halfA,
    xB, y, -halfB,
    xA, y, halfA,
    xB, y, halfB,
  ]);
  const normals = new Float32Array([
    0, 1, 0,
    0, 1, 0,
    0, 1, 0,
    0, 1, 0,
  ]);
  const uvs = new Float32Array([
    xA * uvScale, -halfA * uvScale,
    xB * uvScale, -halfB * uvScale,
    xA * uvScale, halfA * uvScale,
    xB * uvScale, halfB * uvScale,
  ]);
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex([0, 2, 1, 1, 2, 3]);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

// ===========================================================================
// 2. 商店街メイン通り 提灯＆袖看板（夕方・夜の温かみある商店街演出）
// ===========================================================================

function buildShotengaiNightDecor(
  parent: THREE.Group,
  aniso: number,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  trackMat: <T extends THREE.Material>(m: T) => T,
  trackTex: <T extends THREE.Texture>(t: T) => T,
  ownedInstancedMeshes: THREE.InstancedMesh[],
  trackEmissive: (
    mat: THREE.MeshStandardMaterial,
    baseColor: THREE.Color,
    dayIntensity: number,
    nightIntensity: number,
  ) => void,
  nightOnlyObjects: THREE.Object3D[],
  nightOpacityMats: Array<{ mat: THREE.Material; maxOpacity: number }>,
): void {
  // 建物軒下沿い (Y = 3.65m 以上・道路外縁 X ≈ 189.45 / 195.20) に配置し、
  // 徒歩・車両・カメラに一切干渉しない高さを厳守
  const redLanternCoords: ReadonlyArray<[number, number, number]> = [
    [189.48, 3.65, -52.0],
    [189.48, 3.65, -42.0],
    [189.48, 3.65, -28.0],
    [189.48, 3.65, -18.0],
    [195.18, 3.65, -46.0],
    [195.18, 3.65, -34.0],
    [195.18, 3.65, -22.0],
    [195.18, 3.65, -8.0],
    [189.48, 3.65, 11.5],
    [195.18, 3.65, 15.0],
  ];

  const warmLanternCoords: ReadonlyArray<[number, number, number]> = [
    [189.48, 3.65, -47.0],
    [189.48, 3.65, -37.0],
    [189.48, 3.65, -23.0],
    [195.18, 3.65, -40.0],
    [195.18, 3.65, -28.0],
    [195.18, 3.65, -14.0],
    [189.48, 3.65, 7.5],
    [195.18, 3.65, 11.5],
  ];

  // PHASE 5-G4e: 引き伸ばし球体を廃止し、上下黒口金＋蛇腹リブの LatheGeometry ＆ 256px和紙テクスチャ（文字・透けムラ）へ刷新
  // 既存 InstancedMesh 2 DC 構成および夜間 setNightFactor 連動発光を完全維持
  const lanternGeo = trackGeo(createWashiChouchinGeometry());
  const lanternWashiTex = createWashiLanternTexture(aniso, trackTex);

  const redLanternMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd94532,
      map: lanternWashiTex,
      emissiveMap: lanternWashiTex,
      roughness: 0.68,
      metalness: 0.02,
      emissive: UNLIT_COLOR.clone(),
      emissiveIntensity: 0,
      fog: true,
    }),
  );
  trackEmissive(redLanternMat, LANTERN_RED_EMISSIVE, 0.0, 1.75);

  const warmLanternMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf6ebd6,
      map: lanternWashiTex,
      emissiveMap: lanternWashiTex,
      roughness: 0.66,
      metalness: 0.02,
      emissive: UNLIT_COLOR.clone(),
      emissiveIntensity: 0,
      fog: true,
    }),
  );
  trackEmissive(warmLanternMat, LANTERN_WARM_EMISSIVE, 0.0, 1.62);

  const dummy = new THREE.Object3D();

  const redInst = new THREE.InstancedMesh(
    lanternGeo,
    redLanternMat,
    redLanternCoords.length,
  );
  redInst.name = 'ShotengaiRedLanterns';
  redInst.castShadow = false;
  redInst.receiveShadow = false;
  redInst.frustumCulled = false;
  for (let i = 0; i < redLanternCoords.length; i += 1) {
    const [x, y, z] = redLanternCoords[i];
    dummy.position.set(x, y, z);
    // 商店街通り側へ筆文字面が正対するよう微調整
    dummy.rotation.set(0, x < 192.3 ? Math.PI * 0.5 : -Math.PI * 0.5, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    redInst.setMatrixAt(i, dummy.matrix);
  }
  redInst.instanceMatrix.needsUpdate = true;
  ownedInstancedMeshes.push(redInst);
  parent.add(redInst);

  const warmInst = new THREE.InstancedMesh(
    lanternGeo,
    warmLanternMat,
    warmLanternCoords.length,
  );
  warmInst.name = 'ShotengaiWarmLanterns';
  warmInst.castShadow = false;
  warmInst.receiveShadow = false;
  warmInst.frustumCulled = false;
  for (let i = 0; i < warmLanternCoords.length; i += 1) {
    const [x, y, z] = warmLanternCoords[i];
    dummy.position.set(x, y, z);
    dummy.rotation.set(0, x < 192.3 ? Math.PI * 0.5 : -Math.PI * 0.5, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    warmInst.setMatrixAt(i, dummy.matrix);
  }
  warmInst.instanceMatrix.needsUpdate = true;
  ownedInstancedMeshes.push(warmInst);
  parent.add(warmInst);

  // 日本商店街の袖看板（縦長行灯サイン、256×512 CanvasTexture 1枚共有 = ~0.67MB VRAM、1DC InstancedMesh）
  const signTex = createShotengaiSignTexture(aniso, trackTex);
  const signMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: signTex,
      emissiveMap: signTex,
      emissive: UNLIT_COLOR.clone(),
      emissiveIntensity: 0,
      roughness: 0.42,
      metalness: 0.08,
      fog: true,
    }),
  );
  trackEmissive(signMat, SIGN_GLOW_COLOR, 0.0, 1.35);

  const signSpecs: ReadonlyArray<{ x: number; y: number; z: number; yaw: number }> = [
    { x: 189.62, y: 4.9, z: -49.5, yaw: 0 },
    { x: 189.62, y: 5.2, z: -31.0, yaw: 0 },
    { x: 189.62, y: 4.8, z: -21.5, yaw: 0 },
    { x: 195.02, y: 5.4, z: -43.5, yaw: Math.PI },
    { x: 195.02, y: 5.0, z: -26.5, yaw: Math.PI },
    { x: 195.02, y: 4.9, z: -12.0, yaw: Math.PI },
  ];

  const signGeo = trackGeo(new THREE.BoxGeometry(0.68, 1.95, 0.16));
  const signInst = new THREE.InstancedMesh(signGeo, signMat, signSpecs.length);
  signInst.name = 'ShotengaiVerticalSigns';
  signInst.castShadow = false;
  signInst.receiveShadow = false;
  signInst.frustumCulled = false;
  for (let i = 0; i < signSpecs.length; i += 1) {
    const s = signSpecs[i];
    dummy.position.set(s.x, s.y, s.z);
    dummy.rotation.set(0, s.yaw, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    signInst.setMatrixAt(i, dummy.matrix);
  }
  signInst.instanceMatrix.needsUpdate = true;
  ownedInstancedMeshes.push(signInst);
  parent.add(signInst);

  // 商店街軒下の温色ソフトグロースプライト（夜間のみ表示、1マテリアル共有）
  const haloTex = trackTex(
    createRadialGlowTexture(
      64,
      'rgba(255, 224, 168, 0.9)',
      'rgba(255, 165, 92, 0.32)',
      'rgba(255, 120, 48, 0.0)',
    ),
  );
  const haloMat = trackMat(
    new THREE.SpriteMaterial({
      map: haloTex,
      color: 0xffd196,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: true,
    }),
  );
  nightOpacityMats.push({ mat: haloMat, maxOpacity: 0.42 });

  const haloGroup = new THREE.Group();
  haloGroup.name = 'ShotengaiLanternHalos';
  haloGroup.visible = false;
  for (let i = 0; i < redLanternCoords.length; i += 2) {
    const [x, y, z] = redLanternCoords[i];
    const sp = new THREE.Sprite(haloMat);
    sp.position.set(x, y, z);
    sp.scale.set(2.2, 2.2, 1);
    haloGroup.add(sp);
  }
  for (let i = 0; i < warmLanternCoords.length; i += 2) {
    const [x, y, z] = warmLanternCoords[i];
    const sp = new THREE.Sprite(haloMat);
    sp.position.set(x, y, z);
    sp.scale.set(2.1, 2.1, 1);
    haloGroup.add(sp);
  }
  nightOnlyObjects.push(haloGroup);
  parent.add(haloGroup);
}

/**
 * PHASE 5-G4e: 上下黒口金＋竹蛇腹リブを備えた日本式長提灯 LatheGeometry。
 * 14放射分割・24プロファイル点で近景シルエットと軽量性を両立（castShadow=false）。
 */
function createWashiChouchinGeometry(): THREE.LatheGeometry {
  const pts: THREE.Vector2[] = [
    // 下部黒口金（v ≈ 0.00..0.13）
    new THREE.Vector2(0.004, -0.35),
    new THREE.Vector2(0.092, -0.345),
    new THREE.Vector2(0.112, -0.315),
    new THREE.Vector2(0.106, -0.285),
  ];

  // 和紙胴体（7本蛇腹リブの微細な凹凸プロファイル、v ≈ 0.13..0.87）
  const bodySteps = 16;
  for (let i = 0; i <= bodySteps; i += 1) {
    const t = i / bodySteps;
    const y = -0.275 + t * 0.55;
    // 楕円ベース半径（中央最大 0.215m、上下端 0.118m）
    const oval = Math.sin(t * Math.PI);
    const baseR = 0.118 + 0.097 * Math.pow(Math.max(0, oval), 0.58);
    // 蛇腹竹ひごリブ（7段）
    const rib = Math.sin(t * 7 * Math.PI * 2) * 0.0085 * (0.45 + 0.55 * oval);
    pts.push(new THREE.Vector2(baseR + rib, y));
  }

  // 上部黒口金＆吊り金具（v ≈ 0.87..1.00）
  pts.push(
    new THREE.Vector2(0.106, 0.285),
    new THREE.Vector2(0.114, 0.315),
    new THREE.Vector2(0.092, 0.345),
    new THREE.Vector2(0.032, 0.362),
    new THREE.Vector2(0.004, 0.37),
  );

  const geo = new THREE.LatheGeometry(pts, 14);
  geo.computeVertexNormals();
  return geo;
}

/**
 * PHASE 5-G4e: 256×256 和紙提灯 CanvasTexture（上下黒口金・蛇腹陰影・和紙繊維透けムラ・筆文字）。
 * map と emissiveMap で共用することで、夜間点灯時も上下黒口金と筆文字が暗く引き締まり和紙部のみ温かく透過発光する。
 */
function createWashiLanternTexture(
  aniso: number,
  trackTex: <T extends THREE.Texture>(t: T) => T,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    // 1. 和紙ベース（中央がわずかに明るく、上下へ向かって自然に減衰する透けムラ）
    const washiGrad = ctx.createLinearGradient(0, 32, 0, 224);
    washiGrad.addColorStop(0.0, '#d8ccb8');
    washiGrad.addColorStop(0.22, '#f5ecd9');
    washiGrad.addColorStop(0.5, '#fffaf0');
    washiGrad.addColorStop(0.78, '#f4ead6');
    washiGrad.addColorStop(1.0, '#d2c5b0');
    ctx.fillStyle = washiGrad;
    ctx.fillRect(0, 0, 256, 256);

    // 2. 和紙繊維の微細な透けムラ（有機的な縦横繊維ストローク）
    for (let i = 0; i < 110; i += 1) {
      const fx = (i * 53) % 256;
      const fy = 34 + ((i * 37) % 188);
      const fw = 10 + (i % 24);
      const fh = 1 + (i % 3);
      ctx.fillStyle =
        i % 2 === 0
          ? 'rgba(255, 252, 244, 0.22)'
          : 'rgba(148, 126, 98, 0.11)';
      ctx.fillRect(fx, fy, fw, fh);
    }

    // 3. 7段の竹ひご蛇腹リブの影ライン
    for (let r = 0; r < 8; r += 1) {
      const ry = 42 + r * 24.5;
      ctx.fillStyle = 'rgba(72, 46, 32, 0.34)';
      ctx.fillRect(0, ry, 256, 2.2);
      ctx.fillStyle = 'rgba(255, 250, 238, 0.24)';
      ctx.fillRect(0, ry + 2.2, 256, 1.4);
    }

    // 4. 商店街筆文字（表裏 2 面 x=64, 192 へ縦書き配置）
    ctx.fillStyle = '#1c1512';
    ctx.font = 'bold 34px serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const frontChars = ['味', '処', '酒'];
    for (const cx of [64, 192]) {
      for (let i = 0; i < frontChars.length; i += 1) {
        ctx.fillText(frontChars[i], cx, 78 + i * 48);
      }
    }

    // 5. 上下黒漆塗り口金（LatheGeometry の V=0.87..1.00 / V=0.00..0.13 に対応）
    ctx.fillStyle = '#141110';
    ctx.fillRect(0, 0, 256, 34);
    ctx.fillRect(0, 222, 256, 34);

    // 口金エッジのほのかな金・真鍮縁ライン
    ctx.fillStyle = '#4a3c2a';
    ctx.fillRect(0, 32, 256, 3);
    ctx.fillRect(0, 221, 256, 3);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = aniso;
  tex.needsUpdate = true;
  return trackTex(tex);
}

function createShotengaiSignTexture(
  aniso: number,
  trackTex: <T extends THREE.Texture>(t: T) => T,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // 温かみのある和風クリーム背景＋朱色枠＋縦書き商店街表記
    ctx.fillStyle = '#f8ebd2';
    ctx.fillRect(0, 0, 256, 512);

    ctx.fillStyle = '#b93124';
    ctx.fillRect(0, 0, 256, 68);
    ctx.fillRect(0, 444, 256, 68);

    ctx.strokeStyle = '#7c241b';
    ctx.lineWidth = 10;
    ctx.strokeRect(14, 14, 228, 484);

    ctx.fillStyle = '#fff5e0';
    ctx.font = 'bold 34px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('一番街', 128, 36);
    ctx.fillText('商店街', 128, 478);

    ctx.fillStyle = '#241a16';
    ctx.font = 'bold 74px serif';
    const chars = ['和', '味', '食', '堂'];
    for (let i = 0; i < chars.length; i += 1) {
      ctx.fillText(chars[i], 128, 128 + i * 82);
    }
  }
  const tex = trackTex(new THREE.CanvasTexture(canvas));
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = aniso;
  tex.needsUpdate = true;
  return tex;
}

// ===========================================================================
// 3. GLB 電柱街灯アーム（11基）の夜間ライトプール＆ハロー (1DC InstancedMesh)
// ===========================================================================

function buildShotengaiPoleNightLights(
  parent: THREE.Group,
  lampHeads: readonly LampHeadPos[],
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  trackMat: <T extends THREE.Material>(m: T) => T,
  trackTex: <T extends THREE.Texture>(t: T) => T,
  ownedInstancedMeshes: THREE.InstancedMesh[],
  nightOnlyObjects: THREE.Object3D[],
  nightOpacityMats: Array<{ mat: THREE.Material; maxOpacity: number }>,
): { poolInst: THREE.InstancedMesh; haloSprites: THREE.Sprite[] } {
  const poolTex = trackTex(
    createRadialGlowTexture(
      128,
      'rgba(255, 226, 174, 0.72)',
      'rgba(255, 194, 118, 0.28)',
      'rgba(255, 160, 74, 0.0)',
    ),
  );
  const poolMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: poolTex,
      color: 0xffd699,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
  );
  nightOpacityMats.push({ mat: poolMat, maxOpacity: 0.44 });

  const poolGeo = trackGeo(new THREE.PlaneGeometry(11.0, 11.0));
  poolGeo.rotateX(-Math.PI / 2);

  const poolInst = new THREE.InstancedMesh(poolGeo, poolMat, lampHeads.length);
  poolInst.name = 'EastJapanStreetLampPools';
  poolInst.castShadow = false;
  poolInst.receiveShadow = false;
  poolInst.frustumCulled = false;
  poolInst.visible = false;

  const haloTex = trackTex(
    createRadialGlowTexture(
      64,
      'rgba(255, 242, 206, 1.0)',
      'rgba(255, 204, 132, 0.44)',
      'rgba(255, 168, 76, 0.0)',
    ),
  );
  const haloMat = trackMat(
    new THREE.SpriteMaterial({
      map: haloTex,
      color: 0xffe4b3,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: true,
    }),
  );
  nightOpacityMats.push({ mat: haloMat, maxOpacity: 0.65 });

  const haloGroup = new THREE.Group();
  haloGroup.name = 'EastJapanStreetLampHalos';
  haloGroup.visible = false;
  const haloSprites: THREE.Sprite[] = [];

  const dummy = new THREE.Object3D();
  for (let i = 0; i < lampHeads.length; i += 1) {
    const lh = lampHeads[i];
    dummy.position.set(lh.x, 0.024, lh.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    poolInst.setMatrixAt(i, dummy.matrix);

    const sp = new THREE.Sprite(haloMat);
    sp.position.set(lh.x, lh.y, lh.z);
    sp.scale.set(3.2, 3.2, 1);
    haloGroup.add(sp);
    haloSprites.push(sp);
  }
  poolInst.instanceMatrix.needsUpdate = true;

  ownedInstancedMeshes.push(poolInst);
  nightOnlyObjects.push(poolInst, haloGroup);
  parent.add(poolInst, haloGroup);

  return { poolInst, haloSprites };
}

// ===========================================================================
// 4. 建物本体＆塀の 0.5m 水平3断面スライス＋外部BFS＋極大矩形分解 AABB 自動生成
// ===========================================================================

function extractShotengaiColliders(
  enclosedBuildingMeshes: readonly THREE.Mesh[],
  wallMeshes: readonly THREE.Mesh[],
): ExtractedColliderRect[] {
  const cell = 0.5;
  const minX = 164.0;
  const maxX = 232.0;
  const minZ = -92.0;
  const maxZ = 52.0;
  const cols = Math.round((maxX - minX) / cell); // 136
  const rows = Math.round((maxZ - minZ) / cell); // 288
  const totalCells = cols * rows;

  const bldgWallGrid = new Uint8Array(totalCells);
  const openWallGrid = new Uint8Array(totalCells);
  const roofHeightGrid = new Float32Array(totalCells);

  const va = new THREE.Vector3();
  const vb = new THREE.Vector3();
  const vc = new THREE.Vector3();

  const markSeg = (
    grid: Uint8Array,
    x0: number,
    z0: number,
    x1: number,
    z1: number,
  ): void => {
    const dist = Math.hypot(x1 - x0, z1 - z0);
    const steps = Math.max(1, Math.ceil(dist / (cell * 0.45)));
    for (let s = 0; s <= steps; s += 1) {
      const t = s / steps;
      const x = x0 + (x1 - x0) * t;
      const z = z0 + (z1 - z0) * t;
      const cx = Math.floor((x - minX) / cell);
      const cz = Math.floor((z - minZ) / cell);
      if (cx >= 0 && cx < cols && cz >= 0 && cz < rows) {
        grid[cz * cols + cx] = 1;
      }
    }
  };

  const sliceTriAtY = (
    grid: Uint8Array,
    p0: THREE.Vector3,
    p1: THREE.Vector3,
    p2: THREE.Vector3,
    y: number,
  ): void => {
    let hitCount = 0;
    let hx0 = 0;
    let hz0 = 0;
    let hx1 = 0;
    let hz1 = 0;

    const testEdge = (a: THREE.Vector3, b: THREE.Vector3): void => {
      const d1 = a.y - y;
      const d2 = b.y - y;
      if ((d1 <= 0 && d2 > 0) || (d2 <= 0 && d1 > 0)) {
        const t = -d1 / (d2 - d1);
        const ix = a.x + (b.x - a.x) * t;
        const iz = a.z + (b.z - a.z) * t;
        if (hitCount === 0) {
          hx0 = ix;
          hz0 = iz;
          hitCount = 1;
        } else if (hitCount === 1) {
          hx1 = ix;
          hz1 = iz;
          hitCount = 2;
        }
      }
    };

    testEdge(p0, p1);
    testEdge(p1, p2);
    testEdge(p2, p0);

    if (hitCount === 2) {
      markSeg(grid, hx0, hz0, hx1, hz1);
    }
  };

  const rasterizeMeshes = (
    meshes: readonly THREE.Mesh[],
    targetGrid: Uint8Array,
    sliceHeights: readonly number[],
  ): void => {
    for (let mi = 0; mi < meshes.length; mi += 1) {
      const mesh = meshes[mi];
      const geo = mesh.geometry;
      const posAttr = geo.getAttribute('position');
      if (!posAttr) continue;
      const indexAttr = geo.getIndex();
      const matW = mesh.matrixWorld;
      const triCount = indexAttr
        ? Math.floor(indexAttr.count / 3)
        : Math.floor(posAttr.count / 3);

      for (let t = 0; t < triCount; t += 1) {
        const i0 = indexAttr ? indexAttr.getX(t * 3) : t * 3;
        const i1 = indexAttr ? indexAttr.getX(t * 3 + 1) : t * 3 + 1;
        const i2 = indexAttr ? indexAttr.getX(t * 3 + 2) : t * 3 + 2;

        va.fromBufferAttribute(posAttr, i0).applyMatrix4(matW);
        vb.fromBufferAttribute(posAttr, i1).applyMatrix4(matW);
        vc.fromBufferAttribute(posAttr, i2).applyMatrix4(matW);

        const yMin = Math.min(va.y, vb.y, vc.y);
        const yMax = Math.max(va.y, vb.y, vc.y);
        // 路面縁石・排水蓋等の微細パーツ (<0.45m) を除外し引っかかりを防止
        if (yMax < 0.45) continue;

        for (let si = 0; si < sliceHeights.length; si += 1) {
          const sy = sliceHeights[si];
          if (yMin <= sy && yMax >= sy) {
            sliceTriAtY(targetGrid, va, vb, vc, sy);
          }
        }

        // 屋根高さをセルへ記録（カメラ遮蔽レイキャスト用）
        const cx = Math.floor(((va.x + vb.x + vc.x) / 3 - minX) / cell);
        const cz = Math.floor(((va.z + vb.z + vc.z) / 3 - minZ) / cell);
        if (cx >= 0 && cx < cols && cz >= 0 && cz < rows) {
          const idx = cz * cols + cx;
          if (yMax > roofHeightGrid[idx]) {
            roofHeightGrid[idx] = yMax;
          }
        }
      }
    }
  };

  rasterizeMeshes(enclosedBuildingMeshes, bldgWallGrid, [0.7, 1.4, 2.2]);
  rasterizeMeshes(wallMeshes, openWallGrid, [0.7, 1.3, 1.9]);

  // 屋根高さの近傍補間（2パス膨張で建物内部の空セルにも正確なビル高を伝播）
  const tempHeight = new Float32Array(totalCells);
  for (let pass = 0; pass < 3; pass += 1) {
    tempHeight.set(roofHeightGrid);
    for (let cz = 1; cz < rows - 1; cz += 1) {
      for (let cx = 1; cx < cols - 1; cx += 1) {
        const idx = cz * cols + cx;
        if (tempHeight[idx] > 0.5) continue;
        const best = Math.max(
          roofHeightGrid[idx - 1],
          roofHeightGrid[idx + 1],
          roofHeightGrid[idx - cols],
          roofHeightGrid[idx + cols],
        );
        if (best > tempHeight[idx]) {
          tempHeight[idx] = best;
        }
      }
    }
    roofHeightGrid.set(tempHeight);
  }

  // 外部 BFS フラッドフィル（密閉建物内部のみ充填し、道路・路地・中庭は完全開放）
  const exterior = new Uint8Array(totalCells);
  const queue = new Int32Array(totalCells);
  let qHead = 0;
  let qTail = 0;

  const enqueue = (cx: number, cz: number): void => {
    const idx = cz * cols + cx;
    if (bldgWallGrid[idx] || exterior[idx]) return;
    exterior[idx] = 1;
    queue[qTail] = idx;
    qTail += 1;
  };

  for (let cx = 0; cx < cols; cx += 1) {
    enqueue(cx, 0);
    enqueue(cx, rows - 1);
  }
  for (let cz = 0; cz < rows; cz += 1) {
    enqueue(0, cz);
    enqueue(cols - 1, cz);
  }

  while (qHead < qTail) {
    const cur = queue[qHead];
    qHead += 1;
    const cx = cur % cols;
    const cz = (cur - cx) / cols;
    if (cx > 0) enqueue(cx - 1, cz);
    if (cx + 1 < cols) enqueue(cx + 1, cz);
    if (cz > 0) enqueue(cx, cz - 1);
    if (cz + 1 < rows) enqueue(cx, cz + 1);
  }

  const solidBldg = new Uint8Array(totalCells);
  const solidWall = new Uint8Array(totalCells);
  for (let i = 0; i < totalCells; i += 1) {
    if (bldgWallGrid[i] || !exterior[i]) {
      solidBldg[i] = 1;
    } else if (openWallGrid[i]) {
      solidWall[i] = 1;
    }
  }

  // 商店街メイン通り・中央西口接続道路・北横通り・南横通りの走行・歩行クリアランスを厳密保証
  for (let cz = 0; cz < rows; cz += 1) {
    const wz = minZ + (cz + 0.5) * cell;
    for (let cx = 0; cx < cols; cx += 1) {
      const wx = minX + (cx + 0.5) * cell;
      const inMainStreet =
        wx >= 189.7 && wx <= 194.9 && wz >= -80.6 && wz <= 31.9;
      const inWestEntrance =
        wx >= 164.0 && wx <= 190.0 && wz >= -3.85 && wz <= 3.85;
      const inNorthCross =
        wx >= 164.0 && wx <= 220.0 && wz >= -80.2 && wz <= -71.6;
      const inSouthCross =
        wx >= 164.0 && wx <= 220.0 && wz >= 23.8 && wz <= 31.6;

      if (inMainStreet || inWestEntrance || inNorthCross || inSouthCross) {
        const idx = cz * cols + cx;
        solidBldg[idx] = 0;
        solidWall[idx] = 0;
      }
    }
  }

  // 貪欲極大矩形分解（軽量な最小個数の AABB を生成）
  const decompose = (
    grid: Uint8Array,
    isWallOnly: boolean,
    minAreaSqM: number,
  ): ExtractedColliderRect[] => {
    const rem = new Uint8Array(grid);
    const out: ExtractedColliderRect[] = [];

    for (let cz = 0; cz < rows; cz += 1) {
      for (let cx = 0; cx < cols; cx += 1) {
        if (!rem[cz * cols + cx]) continue;

        let w = 1;
        while (cx + w < cols && rem[cz * cols + cx + w]) {
          w += 1;
        }
        let h = 1;
        while (cz + h < rows) {
          let rowOk = true;
          const rowBase = (cz + h) * cols + cx;
          for (let dx = 0; dx < w; dx += 1) {
            if (!rem[rowBase + dx]) {
              rowOk = false;
              break;
            }
          }
          if (!rowOk) break;
          h += 1;
        }

        let maxY = 0;
        for (let dz = 0; dz < h; dz += 1) {
          const rowBase = (cz + dz) * cols + cx;
          for (let dx = 0; dx < w; dx += 1) {
            const idx = rowBase + dx;
            rem[idx] = 0;
            if (roofHeightGrid[idx] > maxY) {
              maxY = roofHeightGrid[idx];
            }
          }
        }

        const rMinX = minX + cx * cell;
        const rMaxX = minX + (cx + w) * cell;
        const rMinZ = minZ + cz * cell;
        const rMaxZ = minZ + (cz + h) * cell;
        const area = (rMaxX - rMinX) * (rMaxZ - rMinZ);
        if (area < minAreaSqM) continue;

        out.push({
          minX: rMinX,
          maxX: rMaxX,
          minZ: rMinZ,
          maxZ: rMaxZ,
          maxY: maxY > 0.5 ? maxY : isWallOnly ? 3.2 : 6.0,
          isWallOnly,
        });
      }
    }

    return out;
  };

  const bldgRects = decompose(solidBldg, false, 0.75);
  const wallRects = decompose(solidWall, true, 0.5);
  return [...bldgRects, ...wallRects];
}
