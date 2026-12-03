import * as THREE from 'three';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { getGltfLoader } from '../engine/loaders';

export type VehicleMaterialSanitizeProfile =
  | 'city_bus'
  | 'tourist_bus'
  | 'supercar'
  | 'classic_car';

interface CachedVehicleTemplate {
  scene: THREE.Object3D;
  hasSkinnedMesh: boolean;
}

const templateCache = new Map<string, CachedVehicleTemplate>();
const inflightLoads = new Map<string, Promise<CachedVehicleTemplate>>();

// 全車両共有の軽量ベイク接地影（AOデカール）リソース（128px CanvasTexture 1枚・約0.08MB VRAM・castShadow追加 0）
let sharedVehicleAoGeo: THREE.PlaneGeometry | null = null;
let sharedVehicleAoTex: THREE.CanvasTexture | null = null;
let sharedVehicleAoMat: THREE.MeshBasicMaterial | null = null;
let sharedVehicleAoRefCount = 0;

/**
 * PHASE 5-VEH1: プレイヤー運転車両と AI 交通車両で同一 GLB テンプレート（ジオメトリ・テクスチャ）を共有キャッシュする。
 * 重複ダウンロード・VRAM 浪費を防止し、SkinnedMesh を含むモデル（路線バス等）は SkeletonUtils.clone で安全複製する。
 */
export function loadSharedVehicleTemplate(
  url: string,
): Promise<CachedVehicleTemplate> {
  const cached = templateCache.get(url);
  if (cached) return Promise.resolve(cached);

  const pending = inflightLoads.get(url);
  if (pending) return pending;

  const loader = getGltfLoader();
  const promise = loader
    .loadAsync(url)
    .then((gltf) => {
      let hasSkinnedMesh = false;
      gltf.scene.traverse((obj) => {
        if (obj instanceof THREE.SkinnedMesh) {
          hasSkinnedMesh = true;
        }
      });
      const entry: CachedVehicleTemplate = {
        scene: gltf.scene,
        hasSkinnedMesh,
      };
      templateCache.set(url, entry);
      inflightLoads.delete(url);
      return entry;
    })
    .catch((err) => {
      inflightLoads.delete(url);
      throw err;
    });

  inflightLoads.set(url, promise);
  return promise;
}

/**
 * 共有テンプレートから車両インスタンスを安全にクローンする。
 * - cloneMaterials = true（運転可能車両向け）: テクスチャ参照は 100% 共有しつつマテリアル本体のみ複製し、
 *   損傷・煤・ライト点滅・濡れ変化が AI 交通クローン側へ波及するのを防ぐ。
 * - cloneMaterials = false（AI 交通車両向け）: ジオメトリ・マテリアル・テクスチャをすべて完全共有。
 */
export function cloneSharedVehicleScene(
  entry: CachedVehicleTemplate,
  cloneMaterials: boolean,
): THREE.Object3D {
  const cloned = entry.hasSkinnedMesh
    ? SkeletonUtils.clone(entry.scene)
    : entry.scene.clone(true);

  if (cloneMaterials) {
    const matMap = new Map<THREE.Material, THREE.Material>();
    cloned.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      if (Array.isArray(obj.material)) {
        obj.material = obj.material.map((m) => {
          let dup = matMap.get(m);
          if (!dup) {
            dup = m.clone();
            matMap.set(m, dup);
          }
          return dup;
        });
      } else if (obj.material) {
        let dup = matMap.get(obj.material);
        if (!dup) {
          dup = obj.material.clone();
          matMap.set(obj.material, dup);
        }
        obj.material = dup;
      }
    });
  }

  return cloned;
}

/**
 * M1 iPad Air（8GB）60FPS 保護のための車両マテリアル正規化。
 * - KHR_materials_transmission による毎フレームのオフスクリーン再レンダリングパスを完全無効化（transmission = 0）。
 * - 路線バス外装（BLEND 単一アトラス）の深度書き込みを有効化して裏壁透け・ソート破綻を防止。
 * - 過剰な emissiveStrength / 非金属の高 metalness を現実的な PBR 範囲へ補正。
 */
export function sanitizeVehicleMaterials(
  model: THREE.Object3D,
  maxAnisotropy: number,
  castShadow: boolean,
  profile?: VehicleMaterialSanitizeProfile,
): void {
  const anisotropy = Math.min(4, Math.max(1, maxAnisotropy));
  const seen = new Set<THREE.Material>();

  model.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    obj.castShadow = castShadow;
    obj.receiveShadow = true;

    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const mat of mats) {
      if (!mat || seen.has(mat)) continue;
      seen.add(mat);

      const stdMat = mat as THREE.MeshStandardMaterial;
      if (stdMat.map) stdMat.map.anisotropy = anisotropy;
      if (stdMat.normalMap) stdMat.normalMap.anisotropy = anisotropy;
      if (stdMat.roughnessMap) stdMat.roughnessMap.anisotropy = anisotropy;
      if (stdMat.metalnessMap) stdMat.metalnessMap.anisotropy = anisotropy;

      // KHR_materials_transmission を無効化（WebGL2 での全シーン二重描画パスを確実に防ぐ）
      const physMat = mat as THREE.MeshPhysicalMaterial;
      if (typeof physMat.transmission === 'number' && physMat.transmission > 0) {
        physMat.transmission = 0;
        physMat.transmissionMap = null;
        if (!physMat.transparent) {
          physMat.transparent = true;
          physMat.opacity = Math.min(0.45, physMat.opacity || 0.35);
        }
        physMat.roughness = Math.max(0.06, physMat.roughness);
        physMat.envMapIntensity = Math.min(1.15, Math.max(0.85, physMat.envMapIntensity || 1.0));
        physMat.needsUpdate = true;
      }

      if (profile === 'city_bus') {
        if (stdMat.name === 'RoAZ_5236') {
          // 車体(不透明76%)＋窓(半透明24%)の複合アトラス: depthWrite=true で裏側透過ソート破綻を防止
          stdMat.transparent = true;
          stdMat.depthWrite = true;
          stdMat.alphaTest = 0.04;
          stdMat.roughness = Math.max(0.32, Math.min(0.58, stdMat.roughness));
          stdMat.metalness = 0.08;
          stdMat.envMapIntensity = 0.88;
          // 過剰な emissiveStrength=10 を昼間の自然な表示域へ抑制（夜間は VehicleLightRig が連動）
          stdMat.emissiveIntensity = Math.min(0.18, stdMat.emissiveIntensity);
          stdMat.needsUpdate = true;
        } else if (stdMat.name === 'Roaz5236_Interior') {
          stdMat.emissiveIntensity = Math.min(0.22, stdMat.emissiveIntensity);
          stdMat.roughness = Math.max(0.68, stdMat.roughness);
          stdMat.envMapIntensity = 0.72;
        } else if (stdMat.name === 'BusWheel') {
          stdMat.roughness = 0.84;
          stdMat.metalness = 0.04;
          stdMat.envMapIntensity = 0.75;
        }
      } else if (profile === 'tourist_bus') {
        if (stdMat.name === 'HCR_Touristbus') {
          stdMat.roughness = Math.max(0.24, Math.min(0.48, stdMat.roughness));
          stdMat.metalness = Math.min(0.22, stdMat.metalness);
          stdMat.envMapIntensity = 0.92;
        } else if (stdMat.name === 'HCR_Touristbus_Details') {
          // タイヤ・内装・シャーシ・トリム共用のため過剰な金属化(0.81)を抑制
          stdMat.metalness = Math.min(0.32, stdMat.metalness);
          stdMat.roughness = Math.max(0.42, stdMat.roughness);
          stdMat.envMapIntensity = 0.82;
        } else if (stdMat.name === 'HCR_Touristbus_Glass') {
          stdMat.transparent = true;
          stdMat.opacity = 0.36;
          stdMat.depthWrite = false;
          stdMat.roughness = 0.08;
          stdMat.metalness = 0.12;
          stdMat.envMapIntensity = 1.1;
          stdMat.needsUpdate = true;
        }
      } else if (profile === 'supercar') {
        if (stdMat.name === 'car_body') {
          stdMat.envMapIntensity = 1.05;
        } else if (stdMat.name === 'clearcoat') {
          stdMat.roughness = 0.09;
          stdMat.metalness = 0.22;
          stdMat.envMapIntensity = 1.05;
        } else if (stdMat.name === 'car_tire') {
          stdMat.roughness = Math.max(0.62, stdMat.roughness);
          stdMat.metalness = 0.04;
          stdMat.envMapIntensity = 0.75;
        } else if (stdMat.name === 'car_glass') {
          stdMat.transparent = true;
          stdMat.opacity = 0.52;
          stdMat.depthWrite = false;
          stdMat.roughness = 0.07;
          stdMat.envMapIntensity = 1.1;
          stdMat.needsUpdate = true;
        }
      } else if (profile === 'classic_car') {
        if (stdMat.name === 'blue_paint') {
          stdMat.roughness = Math.max(0.22, stdMat.roughness);
          stdMat.metalness = 0.18;
          stdMat.envMapIntensity = 0.98;
        } else if (stdMat.name === 'tyre_texture_bake') {
          stdMat.roughness = Math.max(0.74, stdMat.roughness);
          stdMat.metalness = 0.02;
          stdMat.envMapIntensity = 0.72;
        } else if (stdMat.name === 'Glass') {
          stdMat.transparent = true;
          stdMat.opacity = 0.34;
          stdMat.depthWrite = false;
          stdMat.roughness = 0.08;
          stdMat.envMapIntensity = 1.08;
          stdMat.needsUpdate = true;
        } else if (
          stdMat.name === 'headlight_glass' ||
          stdMat.name === 'tail_light.010'
        ) {
          stdMat.transparent = true;
          stdMat.opacity = 0.72;
          stdMat.depthWrite = false;
          stdMat.roughness = 0.12;
          stdMat.needsUpdate = true;
        }
      }
    }
  });
}

function createVehicleAoCanvasTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, size, size);
    const img = ctx.createImageData(size, size);
    const data = img.data;
    // 角丸矩形 SDF ベースの滑らかな車体下ベイク接地影（縁がくっきり切れず自然に馴染む）
    const halfX = 0.36;
    const halfY = 0.41;
    const cornerR = 0.14;
    for (let y = 0; y < size; y += 1) {
      const ny = (y + 0.5) / size - 0.5;
      for (let x = 0; x < size; x += 1) {
        const nx = (x + 0.5) / size - 0.5;
        const qx = Math.abs(nx) - (halfX - cornerR);
        const qy = Math.abs(ny) - (halfY - cornerR);
        const outDist = Math.hypot(Math.max(qx, 0), Math.max(qy, 0));
        const inDist = Math.min(Math.max(qx, qy), 0);
        const sdf = outDist + inDist - cornerR;

        let alpha = 0;
        if (sdf <= 0) {
          // 車体直下：中心付近はしっかり接地感、外縁に向けて滑らかにフェード
          const core = Math.min(1, -sdf / 0.16);
          alpha = 0.62 + 0.38 * core;
        } else if (sdf < 0.15) {
          const t = 1 - sdf / 0.15;
          alpha = t * t * 0.62;
        }

        const idx = (y * size + x) * 4;
        data[idx] = 10;
        data[idx + 1] = 13;
        data[idx + 2] = 20;
        data[idx + 3] = Math.round(Math.max(0, Math.min(1, alpha)) * 255);
      }
    }
    ctx.putImageData(img, 0, 0);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export interface VehicleGroundAoDecal {
  mesh: THREE.Mesh;
  dispose: () => void;
}

/**
 * PHASE 5-VEH1: 車種フットプリント寸法に合わせた軽量ベイク接地影（AOデカール）を生成する。
 * 全車両で単一の 128px テクスチャ・PlaneGeometry・MeshBasicMaterial を共有し、castShadow 追加 0 で浮きを防止する。
 */
export function createVehicleGroundAoDecal(
  footprintWidth: number,
  footprintLength: number,
): VehicleGroundAoDecal {
  if (!sharedVehicleAoGeo) {
    sharedVehicleAoGeo = new THREE.PlaneGeometry(1, 1);
    sharedVehicleAoGeo.rotateX(-Math.PI / 2);
  }
  if (!sharedVehicleAoTex) {
    sharedVehicleAoTex = createVehicleAoCanvasTexture();
  }
  if (!sharedVehicleAoMat) {
    sharedVehicleAoMat = new THREE.MeshBasicMaterial({
      map: sharedVehicleAoTex,
      color: 0x0b0e16,
      transparent: true,
      opacity: 0.46,
      depthWrite: false,
      fog: true,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -2,
    });
  }
  sharedVehicleAoRefCount += 1;

  const mesh = new THREE.Mesh(sharedVehicleAoGeo, sharedVehicleAoMat);
  mesh.name = 'VehicleGroundAoDecal';
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.renderOrder = 2;
  // 車体幅・全長よりわずかに広く柔らかな接地影を敷き、Y=0.022 で道路標示(0.018)との Z ファイティングを回避
  mesh.scale.set(
    Math.max(0.65, footprintWidth * 1.18),
    1,
    Math.max(1.4, footprintLength * 1.12),
  );
  mesh.position.set(0, 0.022, 0);

  let disposed = false;
  return {
    mesh,
    dispose: () => {
      if (disposed) return;
      disposed = true;
      sharedVehicleAoRefCount = Math.max(0, sharedVehicleAoRefCount - 1);
      if (sharedVehicleAoRefCount === 0) {
        sharedVehicleAoGeo?.dispose();
        sharedVehicleAoGeo = null;
        sharedVehicleAoMat?.dispose();
        sharedVehicleAoMat = null;
        sharedVehicleAoTex?.dispose();
        sharedVehicleAoTex = null;
      }
    },
  };
}

/**
 * SkinnedMesh の最新バインドポーズ行列を確定してから正確なワールド BBox を計測するヘルパー。
 */
export function computeAccurateModelBox(
  model: THREE.Object3D,
  outBox: THREE.Box3,
): THREE.Box3 {
  model.updateMatrixWorld(true);
  model.traverse((obj) => {
    if (obj instanceof THREE.SkinnedMesh && obj.skeleton) {
      obj.skeleton.update();
      obj.computeBoundingBox();
    }
  });
  return outBox.setFromObject(model);
}

/**
 * エンジン終了時に共有テンプレートキャッシュの GPU リソースを一括解放する。
 */
export function disposeSharedVehicleTemplates(): void {
  const disposedGeos = new Set<THREE.BufferGeometry>();
  const disposedMats = new Set<THREE.Material>();
  const disposedTexs = new Set<THREE.Texture>();

  for (const entry of templateCache.values()) {
    entry.scene.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      if (obj.geometry && !disposedGeos.has(obj.geometry)) {
        disposedGeos.add(obj.geometry);
        obj.geometry.dispose();
      }
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const mat of mats) {
        if (!mat || disposedMats.has(mat)) continue;
        disposedMats.add(mat);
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
          if (tex && !disposedTexs.has(tex)) {
            disposedTexs.add(tex);
            tex.dispose();
          }
        }
        mat.dispose();
      }
    });
  }

  templateCache.clear();
  inflightLoads.clear();
}
