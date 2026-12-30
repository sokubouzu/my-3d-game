/**
 * PHASE 7-ZF2-ASSETS: ZERO FRONTIER 3D GLB アセット共通ローダー＆実寸正規化ファクトリ。
 * - 対象4体（守護神機 / SEC-DRONE-01 / SENTINEL-02 / BOSS ATLAS-01）を `import.meta.env.BASE_URL` 経由で非同期ロード＆キャッシュ。
 * - `THREE.Box3` 実測による目標全高スケール正規化、接地（min.y = 0）または中心原点 `(0, 0, 0)` ピボット補正、
 *   およびモデル別正面向き補正定数 `VR_MODEL_FACING_YAW_OFFSET` を一元管理する。
 * - 複数体同時出現する敵個体はジオメトリ・テクスチャをテンプレートと 100% 共有しつつ、マテリアルのみ個体独立クローンする。
 * - 個体 `dispose()` はクローン済みマテリアルのみを解放し、共有ジオメトリ・テクスチャを絶対に破棄しない。
 * - M1 iPad Air 最適化：全メッシュ `castShadow = false` / `receiveShadow = false`、`transmission = 0` 強制リセット。
 */
import * as THREE from 'three';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { getGltfLoader } from '../engine/loaders';

export type VrAssetModelKey =
  | 'hero_mech'
  | 'sec_drone_01'
  | 'sentinel_02'
  | 'boss_atlas_01'
  | 'arena_building';

export type VrAssetAnchorMode = 'grounded' | 'centered';

export interface VrAssetModelSpec {
  readonly key: VrAssetModelKey;
  /** `public/` 以下の相対パス（解決時は必ず `import.meta.env.BASE_URL` を前置） */
  readonly relativePath: string;
  /** `THREE.Box3` 実測後に合わせる厳密な目標全高 (m) */
  readonly targetHeightM: number;
  /**
   * 任意: 水平最大辺（max(size.x, size.z)）を厳密に合わせる目標寸法 (m)。
   * - 未指定時は `targetHeightM` による等方スケール。
   * - 指定時は X/Z 同一比率（円形台座の真円性を100%維持）で水平寸法を敷地幅へ厳密収める。
   */
  readonly targetHorizontalMaxM?: number;
  /** 任意: ローカル X 軸（横幅）の厳密目標寸法 (m)。指定時は X 軸スケールを独立設定する */
  readonly targetWidthXM?: number;
  /** 任意: ローカル Z 軸（奥行）の厳密目標寸法 (m)。指定時は Z 軸スケールを独立設定する */
  readonly targetDepthZM?: number;
  /** `'grounded'`: 底面 min.y = 0・水平中心 (0, 0) / `'centered'`: 3軸中心 (0, 0, 0) */
  readonly anchorMode: VrAssetAnchorMode;
  /** Three.js 標準前方（+Z）へ正面を揃えるための Y 回転オフセット (rad) */
  readonly facingYawOffset: number;
  /** 最低限の環境反射強度（朝・夕・夜でメタリック装甲が黒く沈まない下限） */
  readonly minEnvMapIntensity: number;
}

/**
 * モデル別 正面向き微調整用 Y 回転オフセット定数 (rad)。
 * - 既定 `0` で GLB 標準正面（+Z）を維持。`arena_building` は配置側で `-Math.PI * 0.5`（海側 -X 向き）を基準とし、
 *   実機目視で向きを微調整したい場合はここだけ変更すれば全配置箇所へ即時反映される。
 */
export const VR_MODEL_FACING_YAW_OFFSET: Readonly<Record<VrAssetModelKey, number>> = {
  hero_mech: 0,
  sec_drone_01: 0,
  sentinel_02: 0,
  boss_atlas_01: 0,
  arena_building: 0,
};

/** ZERO FRONTIER 3D GLB アセット 5 種の正規化仕様テーブル */
export const VR_ASSET_MODEL_SPECS: Readonly<Record<VrAssetModelKey, VrAssetModelSpec>> = {
  hero_mech: {
    key: 'hero_mech',
    relativePath: 'assets/vr/zf_hero_mech_hq.glb',
    targetHeightM: 15.0,
    anchorMode: 'grounded',
    facingYawOffset: VR_MODEL_FACING_YAW_OFFSET.hero_mech,
    minEnvMapIntensity: 1.12,
  },
  sec_drone_01: {
    key: 'sec_drone_01',
    relativePath: 'assets/vr/zf_enemy_drone01.glb',
    targetHeightM: 0.95,
    anchorMode: 'centered',
    facingYawOffset: VR_MODEL_FACING_YAW_OFFSET.sec_drone_01,
    minEnvMapIntensity: 1.05,
  },
  sentinel_02: {
    key: 'sentinel_02',
    relativePath: 'assets/vr/zf_enemy_sentinel02.glb',
    targetHeightM: 2.7,
    anchorMode: 'grounded',
    facingYawOffset: VR_MODEL_FACING_YAW_OFFSET.sentinel_02,
    minEnvMapIntensity: 1.08,
  },
  boss_atlas_01: {
    key: 'boss_atlas_01',
    relativePath: 'assets/vr/zf_boss_atlas01_rigged.glb',
    targetHeightM: 4.5,
    anchorMode: 'grounded',
    facingYawOffset: VR_MODEL_FACING_YAW_OFFSET.boss_atlas_01,
    minEnvMapIntensity: 1.12,
  },
  arena_building: {
    key: 'arena_building',
    relativePath: 'assets/vr/zf_arena_building_hq.glb',
    // POLISH-ZF1-WIDE-AND-PLAZA:
    // 元 GLB 実測: dims=(45.1894, 15.8103, 25.2589), roofTop=13.909, pedestalTop=14.029
    // 横幅 43.90m (sX=0.9715, 旧34.57m比 1.270倍) × 高さ 16.46m (sY=1.0411, 1.050倍) × 奥行 20.77m (sZ=0.8223, 1.075倍)
    // → 屋上台座天面 14.61m、拡張デッキ幅 50.5m (Z∈[15.0, 65.5]) 内に左右各 3.16m 余裕で完全収容
    targetHeightM: 16.46,
    targetWidthXM: 43.9,
    targetDepthZM: 20.77,
    anchorMode: 'grounded',
    facingYawOffset: VR_MODEL_FACING_YAW_OFFSET.arena_building,
    minEnvMapIntensity: 0.9,
  },
};

export interface VrClonedMaterialRecord {
  readonly name: string;
  readonly material: THREE.MeshStandardMaterial;
  readonly baseColor: THREE.Color;
  readonly baseEmissive: THREE.Color;
  readonly baseEmissiveIntensity: number;
  readonly baseEnvMapIntensity: number;
  readonly hasEmissiveMap: boolean;
}

export interface VrClonedModelInstance {
  readonly key: VrAssetModelKey;
  /** 外側ピボット（ローカル +Z 正面、grounded は min.y = 0、centered は中心 (0, 0, 0)） */
  readonly root: THREE.Group;
  /** クローン済み GLB シーンルート（`THREE.AnimationMixer` のバインド先） */
  readonly animationRoot: THREE.Object3D;
  /** テンプレート共有アニメーションクリップ一覧（未リグモデルは空配列） */
  readonly animations: readonly THREE.AnimationClip[];
  /** SkinnedMesh を含むリグ付きモデルか */
  readonly hasSkinnedMesh: boolean;
  /** 個体独立クローン済みの PBR マテリアル一覧（被弾フラッシュ・赤発光・昼夜調整用） */
  readonly materials: readonly VrClonedMaterialRecord[];
  /** `dispose()` 時に解放する個体固有マテリアル参照 */
  readonly ownedMaterials: readonly THREE.Material[];
  /** 正規化後の実寸サイズ (m) */
  readonly measuredSize: {
    readonly x: number;
    readonly y: number;
    readonly z: number;
  };
  /** 個体クローン分のマテリアルのみを解放（共有ジオメトリ・テクスチャは絶対に破棄しない） */
  dispose(): void;
}

interface CachedVrModelTemplate {
  readonly spec: VrAssetModelSpec;
  readonly scene: THREE.Object3D;
  readonly animations: readonly THREE.AnimationClip[];
  readonly hasSkinnedMesh: boolean;
  readonly scaleX: number;
  readonly scaleY: number;
  readonly scaleZ: number;
  readonly offsetX: number;
  readonly offsetY: number;
  readonly offsetZ: number;
  readonly measuredSize: {
    readonly x: number;
    readonly y: number;
    readonly z: number;
  };
}

const resolvedTemplates = new Map<VrAssetModelKey, CachedVrModelTemplate>();
const inflightLoads = new Map<VrAssetModelKey, Promise<CachedVrModelTemplate | null>>();

/** `import.meta.env.BASE_URL` 経由でアセット URL を安全解決する */
export function resolveVrAssetUrl(relativePath: string): string {
  const rawBase =
    typeof import.meta.env.BASE_URL === 'string' &&
    import.meta.env.BASE_URL.length > 0
      ? import.meta.env.BASE_URL
      : './';
  const normalizedBase = rawBase.endsWith('/') ? rawBase : `${rawBase}/`;
  const cleanRel = relativePath.replace(/^\/+/, '');
  return `${normalizedBase}${cleanRel}`;
}

function sanitizeTemplateScene(
  sceneRoot: THREE.Object3D,
  spec: VrAssetModelSpec,
): void {
  sceneRoot.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (let i = 0; i < mats.length; i += 1) {
      const mat = mats[i] as THREE.MeshPhysicalMaterial | undefined;
      if (!mat) continue;
      // M1 iPad Air 二重パス回避: KHR_materials_transmission を必ず 0 にリセット
      if (typeof mat.transmission === 'number' && mat.transmission > 0) {
        mat.transmission = 0;
        mat.needsUpdate = true;
      }
      if ((mat as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
        const std = mat as THREE.MeshStandardMaterial;
        const curEnv =
          typeof std.envMapIntensity === 'number' &&
          Number.isFinite(std.envMapIntensity)
            ? std.envMapIntensity
            : 1.0;
        std.envMapIntensity = Math.max(curEnv, spec.minEnvMapIntensity);
      }
    }
  });
}

function loadTemplateInternal(
  key: VrAssetModelKey,
): Promise<CachedVrModelTemplate | null> {
  const existing = resolvedTemplates.get(key);
  if (existing) {
    return Promise.resolve(existing);
  }
  const inflight = inflightLoads.get(key);
  if (inflight) {
    return inflight;
  }

  const spec = VR_ASSET_MODEL_SPECS[key];
  const url = resolveVrAssetUrl(spec.relativePath);
  const loader = getGltfLoader();

  const promise: Promise<CachedVrModelTemplate | null> = loader
    .loadAsync(url)
    .then((gltf) => {
      const sceneRoot = gltf.scene;
      sanitizeTemplateScene(sceneRoot, spec);

      let hasSkinnedMesh = false;
      sceneRoot.traverse((obj) => {
        if ((obj as THREE.SkinnedMesh).isSkinnedMesh) {
          hasSkinnedMesh = true;
        }
      });

      sceneRoot.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(sceneRoot);

      let scaleX = 1.0;
      let scaleY = 1.0;
      let scaleZ = 1.0;
      let offsetX = 0;
      let offsetY = 0;
      let offsetZ = 0;
      let sizeX = spec.targetHeightM;
      let sizeY = spec.targetHeightM;
      let sizeZ = spec.targetHeightM;

      if (!box.isEmpty()) {
        const size = new THREE.Vector3();
        const center = new THREE.Vector3();
        box.getSize(size);
        box.getCenter(center);

        const rawWidthX = Math.max(0.001, size.x);
        const rawHeight = Math.max(0.001, size.y);
        const rawDepthZ = Math.max(0.001, size.z);
        scaleY = spec.targetHeightM / rawHeight;

        let defaultHorizScale = scaleY;
        if (
          typeof spec.targetHorizontalMaxM === 'number' &&
          Number.isFinite(spec.targetHorizontalMaxM) &&
          spec.targetHorizontalMaxM > 0
        ) {
          const rawHorizMax = Math.max(0.001, Math.max(size.x, size.z));
          defaultHorizScale = spec.targetHorizontalMaxM / rawHorizMax;
        }
        scaleX =
          typeof spec.targetWidthXM === 'number' &&
          Number.isFinite(spec.targetWidthXM) &&
          spec.targetWidthXM > 0
            ? spec.targetWidthXM / rawWidthX
            : defaultHorizScale;
        scaleZ =
          typeof spec.targetDepthZM === 'number' &&
          Number.isFinite(spec.targetDepthZM) &&
          spec.targetDepthZM > 0
            ? spec.targetDepthZM / rawDepthZ
            : defaultHorizScale;

        offsetX = -center.x * scaleX;
        offsetY =
          spec.anchorMode === 'grounded'
            ? -box.min.y * scaleY
            : -center.y * scaleY;
        offsetZ = -center.z * scaleZ;
        sizeX = size.x * scaleX;
        sizeY = size.y * scaleY;
        sizeZ = size.z * scaleZ;
      }

      const animations: readonly THREE.AnimationClip[] = Array.isArray(gltf.animations)
        ? gltf.animations
        : [];

      const template: CachedVrModelTemplate = {
        spec,
        scene: sceneRoot,
        animations,
        hasSkinnedMesh,
        scaleX,
        scaleY,
        scaleZ,
        offsetX,
        offsetY,
        offsetZ,
        measuredSize: { x: sizeX, y: sizeY, z: sizeZ },
      };
      resolvedTemplates.set(key, template);
      inflightLoads.delete(key);
      return template;
    })
    .catch((err) => {
      inflightLoads.delete(key);
      console.warn(
        `[vrAssetModels] Failed to load VR GLB "${key}" (${url}), keeping procedural fallback:`,
        err,
      );
      return null;
    });

  inflightLoads.set(key, promise);
  return promise;
}

function instantiateFromTemplate(
  template: CachedVrModelTemplate,
): VrClonedModelInstance {
  const { spec } = template;

  const root = new THREE.Group();
  root.name = `VrGlb_${spec.key}`;

  const facingGroup = new THREE.Group();
  facingGroup.name = `VrGlbFacing_${spec.key}`;
  facingGroup.rotation.y = spec.facingYawOffset;
  root.add(facingGroup);

  const normGroup = new THREE.Group();
  normGroup.name = `VrGlbNorm_${spec.key}`;
  normGroup.scale.set(template.scaleX, template.scaleY, template.scaleZ);
  normGroup.position.set(template.offsetX, template.offsetY, template.offsetZ);
  facingGroup.add(normGroup);

  // SkinnedMesh を含むリグ付きモデル（SENTINEL-02 / BOSS ATLAS-01 等）は SkeletonUtils.clone で
  // 個体独立の骨格バインドを生成し、複数体同時出現でのボーン混線・消失を完全防止する。
  // ジオメトリ・テクスチャはテンプレートと 100% 共有。
  const clonedScene = template.hasSkinnedMesh
    ? SkeletonUtils.clone(template.scene)
    : template.scene.clone(true);
  normGroup.add(clonedScene);

  // マテリアルのみ個体独立クローン（同一テンプレート内で共有されていた元マテリアルは個体単位で1回だけ複製）
  const matCloneMap = new Map<THREE.Material, THREE.Material>();
  const ownedMaterials: THREE.Material[] = [];
  const materialRecords: VrClonedMaterialRecord[] = [];

  const cloneMaterialOnce = (src: THREE.Material): THREE.Material => {
    const cached = matCloneMap.get(src);
    if (cached) return cached;
    const cloned = src.clone();
    matCloneMap.set(src, cloned);
    ownedMaterials.push(cloned);

    if ((cloned as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
      const std = cloned as THREE.MeshStandardMaterial;
      const phys = cloned as THREE.MeshPhysicalMaterial;
      if (typeof phys.transmission === 'number' && phys.transmission > 0) {
        phys.transmission = 0;
        phys.needsUpdate = true;
      }
      const baseEmissiveIntensity =
        typeof std.emissiveIntensity === 'number' &&
        Number.isFinite(std.emissiveIntensity)
          ? std.emissiveIntensity
          : 1.0;
      const baseEnvMapIntensity =
        typeof std.envMapIntensity === 'number' &&
        Number.isFinite(std.envMapIntensity)
          ? std.envMapIntensity
          : spec.minEnvMapIntensity;
      materialRecords.push({
        name: typeof std.name === 'string' ? std.name : '',
        material: std,
        baseColor: std.color.clone(),
        baseEmissive: std.emissive.clone(),
        baseEmissiveIntensity,
        baseEnvMapIntensity,
        hasEmissiveMap: std.emissiveMap !== null,
      });
    }
    return cloned;
  };

  clonedScene.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    if ((mesh as THREE.SkinnedMesh).isSkinnedMesh) {
      // 骨格変形でバインドポーズ境界球から外れてもフラスタムカリングで消えないように保護
      mesh.frustumCulled = false;
    }
    if (Array.isArray(mesh.material)) {
      mesh.material = mesh.material.map((m) => cloneMaterialOnce(m));
    } else if (mesh.material) {
      mesh.material = cloneMaterialOnce(mesh.material);
    }
  });

  let disposed = false;

  return {
    key: spec.key,
    root,
    animationRoot: clonedScene,
    animations: template.animations,
    hasSkinnedMesh: template.hasSkinnedMesh,
    materials: materialRecords,
    ownedMaterials,
    measuredSize: template.measuredSize,
    dispose(): void {
      if (disposed) return;
      disposed = true;
      root.parent?.remove(root);
      // 共有ジオメトリ・テクスチャは絶対に破棄せず、個体クローン分のマテリアルのみ解放する
      for (let i = 0; i < ownedMaterials.length; i += 1) {
        ownedMaterials[i].dispose();
      }
      ownedMaterials.length = 0;
    },
  };
}

/** 指定モデルのテンプレートを非同期プリロードする */
export async function preloadVrAssetModel(
  key: VrAssetModelKey,
): Promise<boolean> {
  const tpl = await loadTemplateInternal(key);
  return tpl !== null;
}

/** 第1章模擬戦の小型敵2種（SEC-DRONE-01 / SENTINEL-02）を並列プリロードする */
export async function preloadVrChapter1EnemyModels(): Promise<void> {
  await Promise.all([
    loadTemplateInternal('sec_drone_01'),
    loadTemplateInternal('sentinel_02'),
  ]);
}

/** 第1章ボス『ATLAS-01』（17ボーン7クリップリグ付き GLB）をオンデマンドプリロードする */
export async function preloadVrBossAtlas01Model(): Promise<boolean> {
  const tpl = await loadTemplateInternal('boss_atlas_01');
  return tpl !== null;
}

/** 指定モデルがキャッシュ済みで同期クローン可能かを返す */
export function isVrAssetModelReady(key: VrAssetModelKey): boolean {
  return resolvedTemplates.has(key);
}

/**
 * キャッシュ済みテンプレートから即座に独立クローンを生成する（未ロード／失敗時は `null`）。
 * 呼び出し側は `null` の間プロシージャルモデルを表示し、読み込み遅延や失敗でゲーム進行を止めない。
 */
export function createVrAssetModelSync(
  key: VrAssetModelKey,
): VrClonedModelInstance | null {
  const template = resolvedTemplates.get(key);
  if (!template) return null;
  return instantiateFromTemplate(template);
}

/** 指定モデルをロード完了まで待機してから独立クローンを生成する（失敗時は `null`） */
export async function createVrAssetModelAsync(
  key: VrAssetModelKey,
): Promise<VrClonedModelInstance | null> {
  const template = await loadTemplateInternal(key);
  if (!template) return null;
  return instantiateFromTemplate(template);
}

/** 竹芝アリーナ屋上ランドマーク守護神機（全高 15.0m・min.y = 0 厳密接地）を生成 */
export function createVrHeroMechModel(): Promise<VrClonedModelInstance | null> {
  return createVrAssetModelAsync('hero_mech');
}

/** 第1章模擬戦 小型浮遊警備ドローン SEC-DRONE-01（全高 0.95m・中心原点）を生成 */
export function createVrSecDrone01Model(): Promise<VrClonedModelInstance | null> {
  return createVrAssetModelAsync('sec_drone_01');
}

/** 第1章模擬戦 二足歩行コンバットウォーカー SENTINEL-02（全高 2.7m・min.y = 0 厳密接地）を生成 */
export function createVrSentinel02Model(): Promise<VrClonedModelInstance | null> {
  return createVrAssetModelAsync('sentinel_02');
}

/** 第1章ボス『ATLAS-01』（全高 4.5m・min.y = 0 厳密接地、PHASE 7-ZF3 即時呼び出し対応）を生成 */
export function createVrAtlas01Model(): Promise<VrClonedModelInstance | null> {
  return createVrAssetModelAsync('boss_atlas_01');
}

/** 竹芝『ZERO FRONTIER ARENA』ワイド化流線型スタジアム本体 GLB（min.y = 0 厳密接地・全幅 43.90m × 全高 16.46m × 奥行 20.77m）を生成 */
export function createVrArenaBuildingModel(): Promise<VrClonedModelInstance | null> {
  return createVrAssetModelAsync('arena_building');
}

function disposeTemplateResources(tpl: CachedVrModelTemplate): void {
  const seenGeos = new Set<THREE.BufferGeometry>();
  const seenMats = new Set<THREE.Material>();
  const seenTexs = new Set<THREE.Texture>();
  tpl.scene.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    if (mesh.geometry) seenGeos.add(mesh.geometry);
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (let i = 0; i < mats.length; i += 1) {
      const m = mats[i];
      if (!m) continue;
      seenMats.add(m);
      const std = m as THREE.MeshStandardMaterial;
      if (std.map) seenTexs.add(std.map);
      if (std.normalMap) seenTexs.add(std.normalMap);
      if (std.roughnessMap) seenTexs.add(std.roughnessMap);
      if (std.metalnessMap) seenTexs.add(std.metalnessMap);
      if (std.bumpMap) seenTexs.add(std.bumpMap);
      if (std.emissiveMap) seenTexs.add(std.emissiveMap);
      if (std.aoMap) seenTexs.add(std.aoMap);
      if (std.alphaMap) seenTexs.add(std.alphaMap);
    }
  });
  seenGeos.forEach((g) => g.dispose());
  seenMats.forEach((m) => m.dispose());
  seenTexs.forEach((t) => t.dispose());
}

/** 単一モデルのテンプレートキャッシュ（ジオメトリ・マテリアル・テクスチャ）を明示解放する */
export function disposeVrAssetModelEntry(key: VrAssetModelKey): void {
  const tpl = resolvedTemplates.get(key);
  if (tpl) {
    disposeTemplateResources(tpl);
    resolvedTemplates.delete(key);
  }
  inflightLoads.delete(key);
}

/** テンプレートキャッシュ全体の明示解放（通常プレイ中は保持し、アプリ完全終了時のみ使用） */
export function disposeVrAssetModelCache(): void {
  resolvedTemplates.forEach((tpl) => {
    disposeTemplateResources(tpl);
  });
  resolvedTemplates.clear();
  inflightLoads.clear();
}
