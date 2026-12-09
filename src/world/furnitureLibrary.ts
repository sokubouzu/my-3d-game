import * as THREE from 'three';
import { getGltfLoader } from '../engine/loaders';
import {
  FURNITURE_LIBRARY_MANIFEST,
  type FurnitureAssetId,
  type HomeFurniturePlacementSpec,
} from './playerHomeFurnitureConfig';

/**
 * PHASE 5-HOME4: 自宅・将来の店舗/施設間でジオメトリ＆テクスチャを100%共有再利用できる
 * 共通家具 GLB ライブラリローダー（M1 iPad Air 8GB / 60FPS 最適化基準）。
 *
 * - すべてのメッシュで castShadow = false 強制（リアルタイム影追加 0）
 * - KHR_materials_transmission を完全無効化（WebGL2 二重パス防止）
 * - 同一モデルの複数配置は Mesh.geometry / Mesh.material / Texture を共有再利用
 */
export interface FurnitureTemplate {
  readonly id: FurnitureAssetId;
  readonly templateRoot: THREE.Object3D;
  readonly rawMinY: number;
  readonly rawMaxY: number;
  readonly maxTexturePx: number;
  readonly meshCount: number;
  readonly emissiveMaterials: readonly {
    readonly mat: THREE.MeshStandardMaterial;
    readonly baseIntensity: number;
  }[];
}

const templateCache = new Map<FurnitureAssetId, Promise<FurnitureTemplate | null>>();

/**
 * PHASE 5-HOME6-FIX1: 回転ノードを含む GLB でも 8 頂点 AABB 膨張による浮き・沈みを防止するため、
 * ロード時 1 回のみ全実頂点を mesh.matrixWorld で変換して厳密な実測 Box3 を算出する。
 */
function computePreciseVertexBounds(root: THREE.Object3D): THREE.Box3 {
  root.updateMatrixWorld(true);
  const box = new THREE.Box3();
  const v = new THREE.Vector3();
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const posAttr = obj.geometry?.getAttribute('position');
    if (!posAttr) return;
    const matWorld = obj.matrixWorld;
    for (let i = 0; i < posAttr.count; i += 1) {
      v.fromBufferAttribute(posAttr, i).applyMatrix4(matWorld);
      box.expandByPoint(v);
    }
  });
  return box;
}

function sanitizeFurnitureTemplate(
  id: FurnitureAssetId,
  sceneRoot: THREE.Object3D,
  maxAnisotropy: number,
): FurnitureTemplate {
  const aniso = Math.min(4, Math.max(1, maxAnisotropy));
  const seenMats = new Set<THREE.Material>();
  const emissiveMaterials: { mat: THREE.MeshStandardMaterial; baseIntensity: number }[] = [];
  let maxTexturePx = 0;
  let meshCount = 0;

  const inspectTex = (tex: THREE.Texture | null | undefined): void => {
    if (!tex) return;
    tex.anisotropy = aniso;
    const img = tex.image as { width?: number; height?: number } | undefined;
    if (img) {
      const w = typeof img.width === 'number' ? img.width : 0;
      const h = typeof img.height === 'number' ? img.height : 0;
      if (w > maxTexturePx) maxTexturePx = w;
      if (h > maxTexturePx) maxTexturePx = h;
    }
  };

  const box = computePreciseVertexBounds(sceneRoot);

  sceneRoot.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    meshCount += 1;
    obj.castShadow = false;
    obj.frustumCulled = true;

    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    let isGlassOrEmissive = false;

    for (let i = 0; i < mats.length; i += 1) {
      const mat = mats[i];
      if (!mat) continue;
      const matName = (mat.name || '').toLowerCase();
      const isGlass = matName.includes('glass');
      const isLampGlobe = matName.includes('globe');
      if (isGlass || isLampGlobe) {
        isGlassOrEmissive = true;
      }

      if (seenMats.has(mat)) continue;
      seenMats.add(mat);

      if (mat instanceof THREE.MeshStandardMaterial) {
        inspectTex(mat.map);
        inspectTex(mat.normalMap);
        inspectTex(mat.roughnessMap);
        inspectTex(mat.metalnessMap);
        inspectTex(mat.aoMap);
        inspectTex(mat.emissiveMap);

        // KHR_materials_transmission 完全無効化
        const phys = mat as THREE.MeshPhysicalMaterial;
        if (typeof phys.transmission === 'number' && phys.transmission > 0) {
          phys.transmission = 0;
          phys.transmissionMap = null;
          phys.thickness = 0;
          phys.ior = 1.5;
        }

        if (isGlass) {
          mat.transparent = true;
          mat.depthWrite = false;
          mat.opacity = 0.28;
          mat.roughness = Math.max(0.08, mat.roughness);
          mat.metalness = Math.min(0.15, mat.metalness);
          mat.envMapIntensity = 1.1;
          mat.side = THREE.DoubleSide;
        } else if (isLampGlobe) {
          mat.emissive.setHex(0xffdfa8);
          mat.emissiveIntensity = 0.88;
          mat.roughness = 0.22;
          mat.envMapIntensity = 0.9;
          emissiveMaterials.push({ mat, baseIntensity: 0.88 });
        } else {
          mat.envMapIntensity = 0.82;
        }
        mat.needsUpdate = true;
      }
    }

    obj.receiveShadow = !isGlassOrEmissive;
  });

  const meta = FURNITURE_LIBRARY_MANIFEST[id];
  const rawMinY = Number.isFinite(box.min.y) ? box.min.y : meta.rawMinY;
  const rawMaxY = Number.isFinite(box.max.y) ? box.max.y : meta.rawMaxY;

  return {
    id,
    templateRoot: sceneRoot,
    rawMinY,
    rawMaxY,
    maxTexturePx: maxTexturePx > 0 ? maxTexturePx : meta.maxTexturePx,
    meshCount,
    emissiveMaterials,
  };
}

/**
 * 共通家具 GLB を非同期ロードし、モジュールキャッシュへ保持する。
 * 同一 ID に対する並列・複数回呼び出しは同一 Promise とジオメトリ/テクスチャを共有する。
 */
export function loadFurnitureTemplate(
  id: FurnitureAssetId,
  maxAnisotropy: number,
): Promise<FurnitureTemplate | null> {
  const existing = templateCache.get(id);
  if (existing) return existing;

  const meta = FURNITURE_LIBRARY_MANIFEST[id];
  const loader = getGltfLoader();

  const promise = new Promise<FurnitureTemplate | null>((resolve) => {
    loader.load(
      meta.url,
      (gltf) => {
        const tpl = sanitizeFurnitureTemplate(id, gltf.scene, maxAnisotropy);
        resolve(tpl);
      },
      undefined,
      (err) => {
        console.warn(`[PHASE 5-HOME4] Failed to load shared furniture ${id}:`, err);
        resolve(null);
      },
    );
  });

  templateCache.set(id, promise);
  return promise;
}

/**
 * キャッシュ済みテンプレートから、ジオメトリ・マテリアル・テクスチャを100%共有する
 * 軽量インスタンスを生成し、指定の床接地または天井取付へ 0mm 精度で整列させる。
 */
export function instantiateSharedFurniture(
  template: FurnitureTemplate,
  spec: HomeFurniturePlacementSpec,
): THREE.Group {
  const wrapper = new THREE.Group();
  wrapper.name = spec.id;

  const cloned = template.templateRoot.clone(true);
  cloned.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.castShadow = false;
      obj.frustumCulled = true;
    }
  });
  cloned.scale.set(spec.scaleX, spec.scaleY, spec.scaleZ);

  // alignMode に応じてスケール後の実測底面/天井面を 0mm 精度で整列
  const offsetY =
    spec.alignMode === 'ceiling'
      ? -template.rawMaxY * spec.scaleY
      : -template.rawMinY * spec.scaleY;
  cloned.position.set(0, offsetY, 0);

  wrapper.add(cloned);
  wrapper.position.set(spec.x, spec.y, spec.z);
  wrapper.rotation.set(0, spec.rotY, 0);
  wrapper.updateMatrixWorld(true);

  return wrapper;
}
