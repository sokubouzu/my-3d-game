import * as THREE from 'three';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { getGltfLoader } from './loaders';
import {
  CROWD_ANIM_FILES,
  CROWD_ANIM_NAMES,
  CROWD_MODEL_FILES,
  CROWD_MODEL_IDS,
  CROWD_MODEL_RAW_HEIGHTS_M,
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
  /** バインドポーズ時の実測全高 (m) */
  readonly bindHeight: number;
  /** 共有立ちモーション（idle）適用時の実測足裏 Box3.min.y (m) */
  readonly standingMinY: number;
  /** FIX-NPC1-POLISH: 各モーション再生サイクル中の最小足裏 Y (m) */
  readonly clipMinY: Readonly<Partial<Record<CrowdAnimName, number>>>;
  /** 共有 sitting モーション適用時の Hips ローカル高さ (m) */
  readonly sittingHipsLocalY: number;
  /** 共有 sitting_talking モーション適用時の Hips ローカル高さ (m) */
  readonly sittingTalkingHipsLocalY: number;
  /** 共有 sitting モーション適用時の最小足裏ローカル Y (m) */
  readonly sittingSoleMinY: number;
  /** 共有 sitting_talking モーション適用時の最小足裏ローカル Y (m) */
  readonly sittingTalkingSoleMinY: number;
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
  readonly bindHeight: number;
  readonly standingMinY: number;
  readonly clipMinY: Readonly<Partial<Record<CrowdAnimName, number>>>;
  readonly sittingHipsLocalY: number;
  readonly sittingTalkingHipsLocalY: number;
  readonly sittingSoleMinY: number;
  readonly sittingTalkingSoleMinY: number;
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
 * PR #10B (保留不具合1「首の棘」根治):
 * Blender glTF エクスポーターが首裏や胸元の一部頂点を静止ボーン `neutral_bone` (weight=1.0) へ
 * 自動割り当てしているため、歩行・着席アニメーション中に該当頂点だけバインド位置に取り残されて棘状に引き伸びる。
 * ロード時1回だけ該当頂点の `skinIndex`/`skinWeight` を同一メッシュ内の最近傍有効頂点からコピーして修復する。
 * - 追加メモリ・毎フレーム CPU 負荷ゼロ。
 */
function repairNeutralBoneSkinWeights(root: THREE.Object3D): number {
  let repairedCount = 0;

  root.traverse((node) => {
    if (!(node instanceof THREE.SkinnedMesh) || !node.skeleton || !node.geometry) {
      return;
    }
    const bones = node.skeleton.bones;
    let neutralIdx = -1;
    let fallbackIdx = -1;
    for (let b = 0; b < bones.length; b += 1) {
      const compact = bones[b].name.toLowerCase().replace(/[^a-z0-9]/g, '');
      if (compact === 'neutralbone') {
        neutralIdx = b;
      } else if (
        fallbackIdx < 0 &&
        (compact === 'mixamorigneck' || compact.endsWith('neck'))
      ) {
        fallbackIdx = b;
      }
    }
    if (neutralIdx < 0) return;

    if (fallbackIdx < 0) {
      for (let b = 0; b < bones.length; b += 1) {
        const compact = bones[b].name.toLowerCase().replace(/[^a-z0-9]/g, '');
        if (compact === 'mixamorigspine2' || compact.endsWith('spine2')) {
          fallbackIdx = b;
          break;
        }
      }
    }
    if (fallbackIdx < 0) fallbackIdx = 0;

    const geo = node.geometry;
    const posAttr = geo.getAttribute('position');
    const idxAttr = geo.getAttribute('skinIndex');
    const wgtAttr = geo.getAttribute('skinWeight');
    if (!posAttr || !idxAttr || !wgtAttr) return;

    const vertCount = posAttr.count;
    const affected: number[] = [];

    for (let i = 0; i < vertCount; i += 1) {
      const hasNeutral =
        (idxAttr.getX(i) === neutralIdx && wgtAttr.getX(i) > 0.001) ||
        (idxAttr.getY(i) === neutralIdx && wgtAttr.getY(i) > 0.001) ||
        (idxAttr.getZ(i) === neutralIdx && wgtAttr.getZ(i) > 0.001) ||
        (idxAttr.getW(i) === neutralIdx && wgtAttr.getW(i) > 0.001);
      if (hasNeutral) {
        affected.push(i);
      }
    }

    if (affected.length === 0) return;

    for (let a = 0; a < affected.length; a += 1) {
      const vi = affected[a];
      const vx = posAttr.getX(vi);
      const vy = posAttr.getY(vi);
      const vz = posAttr.getZ(vi);

      let bestVi = -1;
      let bestDistSq = Infinity;

      for (let j = 0; j < vertCount; j += 1) {
        if (j === vi) continue;
        const jHasNeutral =
          (idxAttr.getX(j) === neutralIdx && wgtAttr.getX(j) > 0.001) ||
          (idxAttr.getY(j) === neutralIdx && wgtAttr.getY(j) > 0.001) ||
          (idxAttr.getZ(j) === neutralIdx && wgtAttr.getZ(j) > 0.001) ||
          (idxAttr.getW(j) === neutralIdx && wgtAttr.getW(j) > 0.001);
        if (jHasNeutral) continue;

        const wSum =
          wgtAttr.getX(j) + wgtAttr.getY(j) + wgtAttr.getZ(j) + wgtAttr.getW(j);
        if (wSum <= 0.5) continue;

        const dx = posAttr.getX(j) - vx;
        const dy = posAttr.getY(j) - vy;
        const dz = posAttr.getZ(j) - vz;
        const dSq = dx * dx + dy * dy + dz * dz;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestVi = j;
        }
      }

      if (bestVi >= 0) {
        idxAttr.setXYZW(
          vi,
          idxAttr.getX(bestVi),
          idxAttr.getY(bestVi),
          idxAttr.getZ(bestVi),
          idxAttr.getW(bestVi),
        );
        wgtAttr.setXYZW(
          vi,
          wgtAttr.getX(bestVi),
          wgtAttr.getY(bestVi),
          wgtAttr.getZ(bestVi),
          wgtAttr.getW(bestVi),
        );
      } else {
        idxAttr.setXYZW(vi, fallbackIdx, 0, 0, 0);
        wgtAttr.setXYZW(vi, 1, 0, 0, 0);
      }
      repairedCount += 1;
    }

    idxAttr.needsUpdate = true;
    wgtAttr.needsUpdate = true;
  });

  return repairedCount;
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

function findNormalizedBone(
  root: THREE.Object3D,
  suffixes: readonly string[],
): THREE.Object3D | null {
  let found: THREE.Object3D | null = null;
  root.traverse((node) => {
    if (found) return;
    const compact = node.name.toLowerCase().replace(/[^a-z0-9]/g, '');
    for (let i = 0; i < suffixes.length; i += 1) {
      const s = suffixes[i];
      if (compact === s || compact.endsWith(s)) {
        found = node;
        return;
      }
    }
  });
  return found;
}

function measureTemplatePoseMetrics(
  modelId: CrowdModelId,
  templateScene: THREE.Group,
  clips: Readonly<Partial<Record<CrowdAnimName, THREE.AnimationClip>>>,
): {
  readonly bindMinY: number;
  readonly bindHeight: number;
  readonly standingMinY: number;
  readonly clipMinY: Readonly<Partial<Record<CrowdAnimName, number>>>;
  readonly sittingHipsLocalY: number;
  readonly sittingTalkingHipsLocalY: number;
  readonly sittingSoleMinY: number;
  readonly sittingTalkingSoleMinY: number;
} {
  const box = new THREE.Box3();
  const bonePos = new THREE.Vector3();

  templateScene.updateMatrixWorld(true);
  box.setFromObject(templateScene);
  const bindMinY =
    Number.isFinite(box.min.y) && Math.abs(box.min.y) < 1.5 ? box.min.y : 0;
  const rawMeasuredHeight = box.max.y - box.min.y;
  const bindHeight =
    Number.isFinite(rawMeasuredHeight) &&
    rawMeasuredHeight >= 0.7 &&
    rawMeasuredHeight <= 2.6
      ? rawMeasuredHeight
      : CROWD_MODEL_RAW_HEIGHTS_M[modelId];

  let standingMinY = bindMinY;
  let sittingHipsLocalY = CROWD_SITTING_HIPS_REF_Y;
  let sittingTalkingHipsLocalY = CROWD_SITTING_TALKING_HIPS_REF_Y;
  const clipMinY: Partial<Record<CrowdAnimName, number>> = {};

  // テンポラリクローン上で全共有クリップの複数位相を評価し、
  // 実メッシュ Box3.min.y とつま先ボーン (ToeBase) 双方から最下点靴底 Y と着席時 Hips 高さを厳密実測
  const probe = SkeletonUtils.clone(templateScene);
  probe.updateMatrixWorld(true);
  const probeMixer = new THREE.AnimationMixer(probe);
  const probeHips = findNormalizedBone(probe, ['hips']);
  const probeLeftToe =
    findNormalizedBone(probe, ['lefttoebase', 'lefttoeend', 'leftfoot']);
  const probeRightToe =
    findNormalizedBone(probe, ['righttoebase', 'righttoeend', 'rightfoot']);

  // バインドポーズ時のつま先ボーン高さから靴底厚みオフセットを算出
  let restToeSoleOffset = 0.035;
  let restToeY = Infinity;
  if (probeLeftToe) {
    probeLeftToe.getWorldPosition(bonePos);
    if (Number.isFinite(bonePos.y)) restToeY = Math.min(restToeY, bonePos.y);
  }
  if (probeRightToe) {
    probeRightToe.getWorldPosition(bonePos);
    if (Number.isFinite(bonePos.y)) restToeY = Math.min(restToeY, bonePos.y);
  }
  if (Number.isFinite(restToeY)) {
    const diff = restToeY - bindMinY;
    if (diff >= 0.008 && diff <= 0.14) {
      restToeSoleOffset = diff;
    }
  }

  const evalClipAtTime = (
    clip: THREE.AnimationClip,
    timeSec: number,
  ): { boxMinY: number; boneSoleY: number; hipsY: number } => {
    probeMixer.stopAllAction();
    const action = probeMixer.clipAction(clip);
    action.reset();
    action.play();
    action.time = Math.max(0, Math.min(Math.max(0, clip.duration - 1e-4), timeSec));
    probeMixer.update(0);
    probe.updateMatrixWorld(true);
    probe.traverse((n) => {
      if (n instanceof THREE.SkinnedMesh && n.skeleton) {
        n.skeleton.update();
      }
    });

    box.setFromObject(probe);
    const boxMinY =
      Number.isFinite(box.min.y) && Math.abs(box.min.y) < 1.5 ? box.min.y : Infinity;

    let minToeY = Infinity;
    if (probeLeftToe) {
      probeLeftToe.getWorldPosition(bonePos);
      if (Number.isFinite(bonePos.y)) minToeY = Math.min(minToeY, bonePos.y);
    }
    if (probeRightToe) {
      probeRightToe.getWorldPosition(bonePos);
      if (Number.isFinite(bonePos.y)) minToeY = Math.min(minToeY, bonePos.y);
    }
    const boneSoleY =
      Number.isFinite(minToeY) && Math.abs(minToeY - restToeSoleOffset) < 1.5
        ? minToeY - restToeSoleOffset
        : Infinity;

    let hipsY = Number.NaN;
    if (probeHips) {
      probeHips.getWorldPosition(bonePos);
      if (Number.isFinite(bonePos.y)) hipsY = bonePos.y;
    }

    return { boxMinY, boneSoleY, hipsY };
  };

  const measureClipCycleMinY = (
    clip: THREE.AnimationClip,
    sampleCount: number,
  ): { minSoleY: number; midHipsY: number } => {
    const dur = Math.max(0.02, clip.duration);
    let minSoleY = Infinity;
    let midHipsY = Number.NaN;
    const midIdx = Math.floor(sampleCount / 2);

    for (let s = 0; s < sampleCount; s += 1) {
      const t = sampleCount <= 1 ? 0.016 : (dur * s) / sampleCount;
      const sample = evalClipAtTime(clip, t);
      const soleCandidate = Math.min(sample.boxMinY, sample.boneSoleY);
      if (Number.isFinite(soleCandidate) && soleCandidate < minSoleY) {
        minSoleY = soleCandidate;
      }
      if (s === midIdx && Number.isFinite(sample.hipsY)) {
        midHipsY = sample.hipsY;
      }
    }

    return {
      minSoleY: Number.isFinite(minSoleY) ? minSoleY : bindMinY,
      midHipsY,
    };
  };

  for (let i = 0; i < CROWD_ANIM_NAMES.length; i += 1) {
    const animName = CROWD_ANIM_NAMES[i];
    const clip = clips[animName];
    if (!clip) continue;
    const samples =
      animName === 'walking' ||
      animName === 'running' ||
      animName === 'start_walking' ||
      animName === 'stop_walking'
        ? 8
        : 4;
    const measured = measureClipCycleMinY(clip, samples);
    clipMinY[animName] = measured.minSoleY;

    if (
      animName === 'sitting' &&
      Number.isFinite(measured.midHipsY) &&
      measured.midHipsY > 0.15 &&
      measured.midHipsY < 1.2
    ) {
      sittingHipsLocalY = measured.midHipsY;
    } else if (
      animName === 'sitting_talking' &&
      Number.isFinite(measured.midHipsY) &&
      measured.midHipsY > 0.15 &&
      measured.midHipsY < 1.2
    ) {
      sittingTalkingHipsLocalY = measured.midHipsY;
    }
  }

  standingMinY =
    clipMinY.idle ?? clipMinY.standing_idle ?? clipMinY.walking ?? bindMinY;
  const sittingSoleMinY = clipMinY.sitting ?? standingMinY;
  const sittingTalkingSoleMinY = clipMinY.sitting_talking ?? sittingSoleMinY;

  probeMixer.stopAllAction();
  probeMixer.uncacheRoot(probe);

  return {
    bindMinY,
    bindHeight,
    standingMinY,
    clipMinY,
    sittingHipsLocalY,
    sittingTalkingHipsLocalY,
    sittingSoleMinY,
    sittingTalkingSoleMinY,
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
        repairNeutralBoneSkinWeights(gltf.scene);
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
      const metrics = measureTemplatePoseMetrics(entry.modelId, entry.scene, clips);
      templates[entry.modelId] = {
        modelId: entry.modelId,
        scene: entry.scene,
        bindMinY: metrics.bindMinY,
        bindHeight: metrics.bindHeight,
        standingMinY: metrics.standingMinY,
        clipMinY: metrics.clipMinY,
        sittingHipsLocalY: metrics.sittingHipsLocalY,
        sittingTalkingHipsLocalY: metrics.sittingTalkingHipsLocalY,
        sittingSoleMinY: metrics.sittingSoleMinY,
        sittingTalkingSoleMinY: metrics.sittingTalkingSoleMinY,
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
    bindHeight: template.bindHeight,
    standingMinY: template.standingMinY,
    clipMinY: template.clipMinY,
    sittingHipsLocalY: template.sittingHipsLocalY,
    sittingTalkingHipsLocalY: template.sittingTalkingHipsLocalY,
    sittingSoleMinY: template.sittingSoleMinY,
    sittingTalkingSoleMinY: template.sittingTalkingSoleMinY,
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
