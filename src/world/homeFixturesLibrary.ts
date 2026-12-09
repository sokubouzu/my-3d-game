import * as THREE from 'three';
import { getGltfLoader } from '../engine/loaders';
import {
  HOME_FIXTURE_LIBRARY_MANIFEST,
  type HomeFixtureAssetId,
  type HomeFixturePlacementSpec,
} from './playerHomeFixturesConfig';

/**
 * PHASE 5-HOME5: 自宅・将来のホテル/住宅施設間でジオメトリ＆テクスチャを 100% 共有再利用できる
 * 共通住宅設備・家電 GLB ライブラリローダー（M1 iPad Air 8GB / 60FPS 最適化基準）。
 *
 * - すべてのメッシュで castShadow = false 強制（リアルタイム影追加 0）
 * - KHR_materials_transmission 完全無効化（WebGL2 二重パス防止）
 * - 同一モデル（例: 1F/2F エアコン室内機）の複数配置は Geometry / Material / Texture を 100% 共有
 * - washing_machine_lite.glb 内の 20m 余剰地面板（Object_5 / ground）を除外してから実測 Box3 算出
 */
export interface HomeFixtureTemplate {
  readonly id: HomeFixtureAssetId;
  readonly templateRoot: THREE.Object3D;
  readonly rawMinX: number;
  readonly rawMaxX: number;
  readonly rawMinY: number;
  readonly rawMaxY: number;
  readonly rawMinZ: number;
  readonly rawMaxZ: number;
  readonly rawCenterX: number;
  readonly rawCenterY: number;
  readonly rawCenterZ: number;
  readonly maxTexturePx: number;
  readonly meshCount: number;
}

const fixtureTemplateCache = new Map<
  HomeFixtureAssetId,
  Promise<HomeFixtureTemplate | null>
>();

function refineHotelFixtureMaterial(
  assetId: HomeFixtureAssetId,
  mat: THREE.MeshStandardMaterial,
): void {
  const matName = mat.name || '';
  const lowerName = matName.toLowerCase();

  // KHR_materials_transmission を完全無効化（WebGL2 全シーン二重パス防止）
  const phys = mat as THREE.MeshPhysicalMaterial;
  if (typeof phys.transmission === 'number' && phys.transmission > 0) {
    phys.transmission = 0;
    phys.transmissionMap = null;
    phys.thickness = 0;
    phys.ior = 1.5;
  }

  if (assetId === 'modern_bedroom_bed__3d_model_lite') {
    if (matName === 'Material.146') {
      // 掛け布団・アクセントクッション：元GLBの過剰 metalness(0.472) を除去して柔らかいホテルファブリックへ
      mat.metalness = 0.0;
      mat.roughness = 0.78;
      mat.envMapIntensity = 0.75;
    } else if (matName === 'Material.010') {
      // マットレス・枕リネン
      mat.metalness = 0.0;
      mat.roughness = Math.max(0.72, mat.roughness);
      mat.envMapIntensity = 0.75;
    } else {
      // ベッドフレーム・ヘッドボード
      mat.metalness = Math.min(0.08, mat.metalness);
      mat.roughness = Math.max(0.45, mat.roughness);
      mat.envMapIntensity = 0.82;
    }
    mat.needsUpdate = true;
    return;
  }

  if (assetId === 'toilet__bathroom_3d_model_lite') {
    if (matName === 'Material.107') {
      // 白陶器便器＆タンク：ホテルライクな光沢白陶器
      mat.metalness = 0.02;
      mat.roughness = 0.16;
      mat.envMapIntensity = 0.95;
    } else if (matName === 'Material.109') {
      mat.metalness = 0.04;
      mat.roughness = 0.28;
      mat.envMapIntensity = 0.88;
    } else if (matName === 'Material.106' || matName === 'Material.093') {
      // クローム洗浄ボタン
      mat.metalness = 0.9;
      mat.roughness = 0.18;
      mat.envMapIntensity = 1.15;
    } else if (matName === 'Material.108') {
      // 便器内封水
      mat.metalness = 0.05;
      mat.roughness = 0.08;
      mat.envMapIntensity = 1.1;
    } else {
      mat.envMapIntensity = 0.85;
    }
    mat.needsUpdate = true;
    return;
  }

  if (assetId === 'modern_basin_with_cabinet_lite') {
    if (matName === 'Ceramics') {
      // 元GLBは baseColor=0.01 & metallic=1 で黒潰れするため、五つ星ホテル調の白陶器ベッセルボウルへ正規化
      mat.color.setHex(0xf4f6f8);
      mat.metalness = 0.04;
      mat.roughness = 0.14;
      mat.envMapIntensity = 1.0;
    } else if (matName === 'Material.008') {
      // 下部メタルフレーム脚：黒潰れ防止のダークブロンズ金属
      mat.color.setHex(0x282c34);
      mat.metalness = 0.65;
      mat.roughness = 0.34;
      mat.envMapIntensity = 0.9;
    } else if (matName === 'Material.011') {
      mat.color.setHex(0x2e323a);
      mat.metalness = 0.25;
      mat.roughness = 0.58;
      mat.envMapIntensity = 0.82;
    } else if (matName === 'Material.006') {
      // 大理石調カウンター天板
      mat.metalness = 0.06;
      mat.roughness = 0.18;
      mat.alphaTest = 0;
      mat.envMapIntensity = 0.95;
    } else if (matName === 'Material.003') {
      // ウォールナット木製引き出し
      mat.metalness = 0.0;
      mat.roughness = 0.54;
      mat.envMapIntensity = 0.85;
    } else if (matName === 'Material.004') {
      mat.metalness = 0.0;
      mat.roughness = 0.46;
      mat.alphaTest = 0;
      mat.envMapIntensity = 0.85;
    } else {
      mat.envMapIntensity = 0.85;
    }
    mat.needsUpdate = true;
    return;
  }

  if (assetId === 'freestanding_bathtub_in_white_acrylic_finish_lite') {
    // 独立型ホワイトアクリルバスタブ：滑らかな光沢アクリル
    mat.color.setHex(0xfafbfc);
    mat.metalness = 0.03;
    mat.roughness = 0.14;
    mat.envMapIntensity = 1.0;
    mat.needsUpdate = true;
    return;
  }

  if (assetId === 'washing_machine_lite') {
    if (lowerName === 'glass') {
      mat.transparent = true;
      mat.depthWrite = false;
      mat.opacity = 0.44;
      mat.roughness = 0.12;
      mat.metalness = 0.1;
      mat.envMapIntensity = 1.1;
    } else {
      mat.envMapIntensity = 0.86;
    }
    mat.needsUpdate = true;
    return;
  }

  if (assetId === 'air_conditioner_lite') {
    if (matName === 'White') {
      mat.roughness = 0.24;
      mat.metalness = 0.04;
      mat.envMapIntensity = 0.92;
    } else if (matName === 'Green') {
      mat.emissive.setHex(0x22c55e);
      mat.emissiveIntensity = 0.5;
      mat.roughness = 0.3;
      mat.envMapIntensity = 0.85;
    } else {
      mat.roughness = Math.min(0.68, mat.roughness);
      mat.envMapIntensity = 0.82;
    }
    mat.needsUpdate = true;
    return;
  }

  // toilet_paper_holder_-_12mb_lite（PBR マップ完備）等
  mat.envMapIntensity = 0.88;
  mat.needsUpdate = true;
}

function sanitizeHomeFixtureTemplate(
  id: HomeFixtureAssetId,
  sceneRoot: THREE.Object3D,
  maxAnisotropy: number,
): HomeFixtureTemplate {
  const meta = HOME_FIXTURE_LIBRARY_MANIFEST[id];
  const excludedMeshSet = new Set<string>(meta.excludedMeshNames);
  const excludedMatSet = new Set<string>(
    meta.excludedMaterialNames.map((n) => n.toLowerCase()),
  );
  const aniso = Math.min(4, Math.max(1, maxAnisotropy));

  // 1. 余剰地面板等の除外対象メッシュを切り離す（Box3 汚染と不要描画を防止）
  const toRemove: THREE.Object3D[] = [];
  sceneRoot.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    if (excludedMeshSet.has(obj.name)) {
      toRemove.push(obj);
      return;
    }
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (let i = 0; i < mats.length; i += 1) {
      const mName = (mats[i]?.name || '').toLowerCase();
      if (mName && excludedMatSet.has(mName)) {
        toRemove.push(obj);
        return;
      }
    }
  });
  for (let i = 0; i < toRemove.length; i += 1) {
    const rm = toRemove[i];
    rm.parent?.remove(rm);
    if (rm instanceof THREE.Mesh) {
      rm.geometry?.dispose();
    }
  }

  const seenMats = new Set<THREE.Material>();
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

  sceneRoot.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(sceneRoot);

  sceneRoot.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    meshCount += 1;
    obj.castShadow = false;
    obj.frustumCulled = true;

    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    let isTransparentGlass = false;

    for (let i = 0; i < mats.length; i += 1) {
      const mat = mats[i];
      if (!mat) continue;
      if ((mat.name || '').toLowerCase() === 'glass') {
        isTransparentGlass = true;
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
        refineHotelFixtureMaterial(id, mat);
      }
    }

    obj.receiveShadow = !isTransparentGlass;
  });

  const validBox =
    Number.isFinite(box.min.x) &&
    Number.isFinite(box.max.x) &&
    Number.isFinite(box.min.y) &&
    Number.isFinite(box.max.y) &&
    Number.isFinite(box.min.z) &&
    Number.isFinite(box.max.z);

  const rawMinX = validBox ? box.min.x : meta.rawMinX;
  const rawMaxX = validBox ? box.max.x : meta.rawMaxX;
  const rawMinY = validBox ? box.min.y : meta.rawMinY;
  const rawMaxY = validBox ? box.max.y : meta.rawMaxY;
  const rawMinZ = validBox ? box.min.z : meta.rawMinZ;
  const rawMaxZ = validBox ? box.max.z : meta.rawMaxZ;

  return {
    id,
    templateRoot: sceneRoot,
    rawMinX,
    rawMaxX,
    rawMinY,
    rawMaxY,
    rawMinZ,
    rawMaxZ,
    rawCenterX: (rawMinX + rawMaxX) * 0.5,
    rawCenterY: (rawMinY + rawMaxY) * 0.5,
    rawCenterZ: (rawMinZ + rawMaxZ) * 0.5,
    maxTexturePx: maxTexturePx > 0 ? maxTexturePx : meta.maxTexturePx,
    meshCount,
  };
}

/**
 * 共通住宅設備・家電 GLB を非同期ロードし、モジュールキャッシュへ保持する。
 * 同一 ID に対する複数回呼び出しは同一テンプレートのジオメトリ・マテリアル・テクスチャを共有する。
 */
export function loadHomeFixtureTemplate(
  id: HomeFixtureAssetId,
  maxAnisotropy: number,
): Promise<HomeFixtureTemplate | null> {
  const existing = fixtureTemplateCache.get(id);
  if (existing) return existing;

  const meta = HOME_FIXTURE_LIBRARY_MANIFEST[id];
  const loader = getGltfLoader();

  const promise = new Promise<HomeFixtureTemplate | null>((resolve) => {
    loader.load(
      meta.url,
      (gltf) => {
        const tpl = sanitizeHomeFixtureTemplate(id, gltf.scene, maxAnisotropy);
        resolve(tpl);
      },
      undefined,
      (err) => {
        console.warn(`[PHASE 5-HOME5] Failed to load shared home fixture ${id}:`, err);
        resolve(null);
      },
    );
  });

  fixtureTemplateCache.set(id, promise);
  return promise;
}

/**
 * キャッシュ済みテンプレートからジオメトリ・マテリアル・テクスチャを 100% 共有する
 * インスタンスを生成し、原点がズレた GLB でも指定の床接地・壁付け・中央揃えへ 0mm 精度で整列させる。
 */
export function instantiateSharedHomeFixture(
  template: HomeFixtureTemplate,
  spec: HomeFixturePlacementSpec,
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

  const offsetX =
    spec.alignX === 'min'
      ? -template.rawMinX * spec.scaleX
      : spec.alignX === 'max'
        ? -template.rawMaxX * spec.scaleX
        : -template.rawCenterX * spec.scaleX;
  const offsetY =
    spec.alignY === 'min'
      ? -template.rawMinY * spec.scaleY
      : spec.alignY === 'max'
        ? -template.rawMaxY * spec.scaleY
        : -template.rawCenterY * spec.scaleY;
  const offsetZ =
    spec.alignZ === 'min'
      ? -template.rawMinZ * spec.scaleZ
      : spec.alignZ === 'max'
        ? -template.rawMaxZ * spec.scaleZ
        : -template.rawCenterZ * spec.scaleZ;

  cloned.position.set(offsetX, offsetY, offsetZ);

  wrapper.add(cloned);
  wrapper.position.set(spec.x, spec.y, spec.z);
  wrapper.rotation.set(0, spec.rotY, 0);
  wrapper.updateMatrixWorld(true);

  return wrapper;
}
