import * as THREE from 'three';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { getGltfLoader } from './loaders';
import {
  CROWD_ANIM_FILES,
  CROWD_ANIM_NAMES,
  CROWD_MODEL_FILES,
  CROWD_MODEL_IDS,
  CROWD_SITTING_HIPS_REF_Y,
  CROWD_SITTING_TALKING_HIPS_REF_Y,
  isHipsPositionTrackName,
  lockHipsHorizontalInPlace,
  normalizeCrowdClipName,
  shouldLockHipsHorizontal,
  type CrowdAnimName,
  type CrowdModelId,
} from './crowdNpcLogic';

export interface LoadedCrowdCharacterTemplate {
  readonly modelId: CrowdModelId;
  readonly scene: THREE.Group;
  /** バインドポーズ時の Box3.min.y (m) */
  readonly bindMinY: number;
  /** 共有立ちモーション（idle）適用時の実測足裏 Box3.min.y (m) */
  readonly standingMinY: number;
  /** 共有 sitting モーション適用時の Hips ローカル高さ (m) */
  readonly sittingHipsLocalY: number;
  /** 共有 sitting_talking モーション適用時の Hips ローカル高さ (m) */
  readonly sittingTalkingHipsLocalY: number;
}

export interface CrowdNpcAssetBundle {
  readonly templates: Readonly<Partial<Record<CrowdModelId, LoadedCrowdCharacterTemplate>>>;
  readonly availableModelIds: readonly CrowdModelId[];
  /** 全NPC間で参照共有する正規化済み AnimationClip（複製禁止） */
  readonly clips: Readonly<Partial<Record<CrowdAnimName, THREE.AnimationClip>>>;
  readonly loadedCharacterCount: number;
  readonly loadedClipCount: number;
}

export interface ClonedCrowdCharacter {
  readonly modelId: CrowdModelId;
  readonly model: THREE.Object3D;
  readonly meshes: readonly THREE.Mesh[];
  readonly standingMinY: number;
  readonly sittingHipsLocalY: number;
  readonly sittingTalkingHipsLocalY: number;
}

let cachedBundlePromise: Promise<CrowdNpcAssetBundle> | null = null;
let cachedBundle: CrowdNpcAssetBundle | null = null;

function resolveCrowdNpcAssetUrl(filename: string): string {
  const rawBase = import.meta.env.BASE_URL || './';
  const normalizedBase = rawBase.endsWith('/') ? rawBase : `${rawBase}/`;
  return `${normalizedBase}assets/npc/${filename}`;
}

function sanitizeCharacterMaterials(
  root: THREE.Object3D,
  maxAnisotropy: number,
): void {
  const aniso = Math.min(4, Math.max(1, maxAnisotropy));
  root.traverse((node) => {
    if (node instanceof THREE.SkinnedMesh && node.skeleton) {
      node.skeleton.update();
    }
    if (!(node instanceof THREE.Mesh)) return;
    node.castShadow = false;
    node.receiveShadow = true;
    node.frustumCulled = false;

    const mats = Array.isArray(node.material) ? node.material : [node.material];
    for (let i = 0; i < mats.length; i += 1) {
      const mat = mats[i];
      if (!mat) continue;
      if (mat instanceof THREE.MeshPhysicalMaterial && mat.transmission > 0) {
        mat.transmission = 0;
      }
      if (mat instanceof THREE.MeshStandardMaterial) {
        if (mat.map) mat.map.anisotropy = aniso;
        if (mat.normalMap) mat.normalMap.anisotropy = aniso;
        if (mat.roughnessMap) mat.roughnessMap.anisotropy = aniso;
        mat.envMapIntensity = 0.8;
        mat.metalness = Math.min(mat.metalness, 0.08);
      }
    }
  });
}

/**
 * 共通モーション GLB から抽出した AnimationClip を正規化する。
 * - クリップ名を小文字スネークケース（idle / standing_idle / walking / ...）へ正規化。
 * - 非 Hips ボーンの .position / .scale トラックを除外し、子供・女性・高齢者の骨格長が
 *   成人男性の骨長へ引き伸ばされる現象を防止。
 * - walking / running / start_walking / stop_walking では Hips.position の X/Z を
 *   0 フレーム目値へ固定して In-Place 化し、Y の上下動のみ保持する。
 */
function normalizeSharedCrowdClip(
  rawClip: THREE.AnimationClip,
  fallbackFileName: string,
  expectedAnimName: CrowdAnimName,
): THREE.AnimationClip {
  const resolvedName =
    normalizeCrowdClipName(rawClip.name, fallbackFileName) ?? expectedAnimName;
  const lockHorizontal = shouldLockHipsHorizontal(resolvedName);
  const keptTracks: THREE.KeyframeTrack[] = [];

  for (let i = 0; i < rawClip.tracks.length; i += 1) {
    const track = rawClip.tracks[i];
    const lowerName = track.name.toLowerCase();

    if (lowerName.endsWith('.scale')) {
      continue;
    }

    if (lowerName.endsWith('.position')) {
      if (!isHipsPositionTrackName(track.name)) {
        // 子ボーンの .position を除外し、各体格（子供・女性・高齢者）の本来の骨長を維持
        continue;
      }
      if (lockHorizontal && track instanceof THREE.VectorKeyframeTrack) {
        const lockedValues = lockHipsHorizontalInPlace(track.values);
        const lockedTrack = new THREE.VectorKeyframeTrack(
          track.name,
          new Float32Array(track.times),
          lockedValues,
          track.getInterpolation(),
        );
        keptTracks.push(lockedTrack);
      } else {
        keptTracks.push(track);
      }
      continue;
    }

    keptTracks.push(track);
  }

  return new THREE.AnimationClip(resolvedName, rawClip.duration, keptTracks);
}

function findHipsBone(root: THREE.Object3D): THREE.Object3D | null {
  let found: THREE.Object3D | null = null;
  root.traverse((node) => {
    if (found) return;
    const compact = node.name.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (compact === 'hips' || compact.endsWith('hips')) {
      found = node;
    }
  });
  return found;
}

function measureTemplatePoseMetrics(
  templateScene: THREE.Group,
  clips: Readonly<Partial<Record<CrowdAnimName, THREE.AnimationClip>>>,
): {
  readonly bindMinY: number;
  readonly standingMinY: number;
  readonly sittingHipsLocalY: number;
  readonly sittingTalkingHipsLocalY: number;
} {
  const box = new THREE.Box3();
  const hipsWorldPos = new THREE.Vector3();

  templateScene.updateMatrixWorld(true);
  box.setFromObject(templateScene);
  const bindMinY =
    Number.isFinite(box.min.y) && Math.abs(box.min.y) < 1.5 ? box.min.y : 0;

  let standingMinY = bindMinY;
  let sittingHipsLocalY = CROWD_SITTING_HIPS_REF_Y;
  let sittingTalkingHipsLocalY = CROWD_SITTING_TALKING_HIPS_REF_Y;

  // テンポラリクローン上で共有クリップを1フレーム評価し、足裏 minY と着席時 Hips 高さを厳密実測
  const probe = SkeletonUtils.clone(templateScene);
  const probeMixer = new THREE.AnimationMixer(probe);
  const probeHips = findHipsBone(probe);

  const sampleClip = (clip: THREE.AnimationClip | undefined): void => {
    if (!clip) return;
    probeMixer.stopAllAction();
    const action = probeMixer.clipAction(clip);
    action.reset();
    action.play();
    probeMixer.update(0.016);
    probe.updateMatrixWorld(true);
    probe.traverse((n) => {
      if (n instanceof THREE.SkinnedMesh && n.skeleton) {
        n.skeleton.update();
      }
    });
  };

  const idleClip = clips.idle ?? clips.standing_idle ?? clips.walking;
  if (idleClip) {
    sampleClip(idleClip);
    box.setFromObject(probe);
    if (Number.isFinite(box.min.y) && Math.abs(box.min.y) < 1.5) {
      standingMinY = box.min.y;
    }
  }

  if (clips.sitting && probeHips) {
    sampleClip(clips.sitting);
    probeHips.getWorldPosition(hipsWorldPos);
    if (Number.isFinite(hipsWorldPos.y) && hipsWorldPos.y > 0.15 && hipsWorldPos.y < 1.2) {
      sittingHipsLocalY = hipsWorldPos.y;
    }
  }

  if (clips.sitting_talking && probeHips) {
    sampleClip(clips.sitting_talking);
    probeHips.getWorldPosition(hipsWorldPos);
    if (Number.isFinite(hipsWorldPos.y) && hipsWorldPos.y > 0.15 && hipsWorldPos.y < 1.2) {
      sittingTalkingHipsLocalY = hipsWorldPos.y;
    }
  }

  probeMixer.stopAllAction();
  probeMixer.uncacheRoot(probe);

  return {
    bindMinY,
    standingMinY,
    sittingHipsLocalY,
    sittingTalkingHipsLocalY,
  };
}

/**
 * 9体のキャラクター GLB と 8本の共通モーション GLB を初回のみ各1回ロードしてキャッシュする。
 * - 個別 GLB の読み込み失敗時は例外で停止せず console.warn でフォールバックする。
 */
export function loadCrowdNpcAssets(
  maxAnisotropy: number,
): Promise<CrowdNpcAssetBundle> {
  if (cachedBundle) {
    return Promise.resolve(cachedBundle);
  }
  if (cachedBundlePromise) {
    return cachedBundlePromise;
  }

  const loader = getGltfLoader();

  cachedBundlePromise = (async (): Promise<CrowdNpcAssetBundle> => {
    // 1. 共通モーション8本を並列ロード
    const animTasks = CROWD_ANIM_NAMES.map(async (animName) => {
      const filename = CROWD_ANIM_FILES[animName];
      const url = resolveCrowdNpcAssetUrl(filename);
      try {
        const gltf = await loader.loadAsync(url);
        const rawClip = gltf.animations[0];
        if (!rawClip) {
          console.warn(`[CrowdNpcAssets] Animation GLB has no clips: ${url}`);
          return null;
        }
        const normalized = normalizeSharedCrowdClip(rawClip, filename, animName);
        return { animName, clip: normalized };
      } catch (err) {
        console.warn(`[CrowdNpcAssets] Failed to load animation GLB (${url}):`, err);
        return null;
      }
    });

    // 2. キャラクター9体を並列ロード
    const modelTasks = CROWD_MODEL_IDS.map(async (modelId) => {
      const filename = CROWD_MODEL_FILES[modelId];
      const url = resolveCrowdNpcAssetUrl(filename);
      try {
        const gltf = await loader.loadAsync(url);
        sanitizeCharacterMaterials(gltf.scene, maxAnisotropy);
        return { modelId, scene: gltf.scene };
      } catch (err) {
        console.warn(`[CrowdNpcAssets] Failed to load character GLB (${url}):`, err);
        return null;
      }
    });

    const [animResults, modelResults] = await Promise.all([
      Promise.all(animTasks),
      Promise.all(modelTasks),
    ]);

    const clips: Partial<Record<CrowdAnimName, THREE.AnimationClip>> = {};
    let loadedClipCount = 0;
    for (let i = 0; i < animResults.length; i += 1) {
      const entry = animResults[i];
      if (entry) {
        clips[entry.animName] = entry.clip;
        loadedClipCount += 1;
      }
    }

    const templates: Partial<Record<CrowdModelId, LoadedCrowdCharacterTemplate>> = {};
    const availableModelIds: CrowdModelId[] = [];
    for (let i = 0; i < modelResults.length; i += 1) {
      const entry = modelResults[i];
      if (!entry) continue;
      const metrics = measureTemplatePoseMetrics(entry.scene, clips);
      templates[entry.modelId] = {
        modelId: entry.modelId,
        scene: entry.scene,
        bindMinY: metrics.bindMinY,
        standingMinY: metrics.standingMinY,
        sittingHipsLocalY: metrics.sittingHipsLocalY,
        sittingTalkingHipsLocalY: metrics.sittingTalkingHipsLocalY,
      };
      availableModelIds.push(entry.modelId);
    }

    const bundle: CrowdNpcAssetBundle = {
      templates,
      availableModelIds,
      clips,
      loadedCharacterCount: availableModelIds.length,
      loadedClipCount,
    };

    cachedBundle = bundle;
    return bundle;
  })();

  return cachedBundlePromise;
}

/**
 * 指定モデル ID のロード済みテンプレートを取得（欠損時はロード済み別素体へ安全フォールバック）。
 */
export function resolveCrowdCharacterTemplate(
  bundle: CrowdNpcAssetBundle,
  preferredModelId: CrowdModelId,
): LoadedCrowdCharacterTemplate | null {
  const exact = bundle.templates[preferredModelId];
  if (exact) return exact;
  for (let i = 0; i < bundle.availableModelIds.length; i += 1) {
    const fallback = bundle.templates[bundle.availableModelIds[i]];
    if (fallback) return fallback;
  }
  return null;
}

/**
 * 共有テンプレートから SkeletonUtils.clone() で独立スケルトン素体を生成する。
 * - 全 Mesh に frustumCulled = false を設定し、カメラ端での SkinnedMesh 誤カリングチラつきを防止。
 * - Geometry / Material / Texture はテンプレートと 100% 共有する。
 */
export function cloneCrowdCharacter(
  template: LoadedCrowdCharacterTemplate,
): ClonedCrowdCharacter {
  const model = SkeletonUtils.clone(template.scene);
  const meshes: THREE.Mesh[] = [];

  model.traverse((node) => {
    if (node instanceof THREE.Mesh) {
      node.frustumCulled = false;
      node.castShadow = false;
      node.receiveShadow = true;
      meshes.push(node);
    }
  });

  return {
    modelId: template.modelId,
    model,
    meshes,
    standingMinY: template.standingMinY,
    sittingHipsLocalY: template.sittingHipsLocalY,
    sittingTalkingHipsLocalY: template.sittingTalkingHipsLocalY,
  };
}

/**
 * 共通 AnimationClip 取得（欠損クリップ時は近いモーションへ安全フォールバック）。
 */
export function resolveSharedCrowdClip(
  bundle: CrowdNpcAssetBundle,
  animName: CrowdAnimName,
): THREE.AnimationClip | null {
  const exact = bundle.clips[animName];
  if (exact) return exact;
  if (animName === 'standing_idle' && bundle.clips.idle) return bundle.clips.idle;
  if (animName === 'idle' && bundle.clips.standing_idle) return bundle.clips.standing_idle;
  if (animName === 'start_walking' || animName === 'stop_walking') {
    return bundle.clips.walking ?? bundle.clips.idle ?? null;
  }
  if (animName === 'running') {
    return bundle.clips.walking ?? bundle.clips.idle ?? null;
  }
  if (animName === 'sitting_talking') {
    return bundle.clips.sitting ?? bundle.clips.idle ?? null;
  }
  if (animName === 'sitting') {
    return bundle.clips.sitting_talking ?? bundle.clips.idle ?? null;
  }
  return bundle.clips.idle ?? bundle.clips.walking ?? null;
}

/**
 * キャッシュ済みテンプレートの GPU リソース（Geometry / Material / Texture）を安全に解放する。
 */
export function disposeCrowdNpcAssetCache(): void {
  const bundle = cachedBundle;
  cachedBundle = null;
  cachedBundlePromise = null;
  if (!bundle) return;

  const disposedGeos = new Set<THREE.BufferGeometry>();
  const disposedMats = new Set<THREE.Material>();
  const disposedTexs = new Set<THREE.Texture>();

  for (let i = 0; i < bundle.availableModelIds.length; i += 1) {
    const tpl = bundle.templates[bundle.availableModelIds[i]];
    if (!tpl) continue;
    tpl.scene.traverse((node) => {
      if (!(node instanceof THREE.Mesh)) return;
      if (node.geometry && !disposedGeos.has(node.geometry)) {
        disposedGeos.add(node.geometry);
        node.geometry.dispose();
      }
      const mats = Array.isArray(node.material) ? node.material : [node.material];
      for (let m = 0; m < mats.length; m += 1) {
        const mat = mats[m];
        if (!mat || disposedMats.has(mat)) continue;
        disposedMats.add(mat);
        if (mat instanceof THREE.MeshStandardMaterial) {
          const maps = [
            mat.map,
            mat.normalMap,
            mat.roughnessMap,
            mat.metalnessMap,
            mat.aoMap,
            mat.emissiveMap,
            mat.alphaMap,
          ];
          for (let t = 0; t < maps.length; t += 1) {
            const tex = maps[t];
            if (tex && !disposedTexs.has(tex)) {
              disposedTexs.add(tex);
              tex.dispose();
            }
          }
        }
        mat.dispose();
      }
    });
  }
}
