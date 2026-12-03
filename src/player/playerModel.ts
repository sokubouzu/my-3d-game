import * as THREE from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { getGltfLoader } from '../engine/loaders';

export const PLAYER_MODEL_URL = './assets/characters/player.glb';
export const TARGET_PLAYER_HEIGHT_METERS = 1.7;

export interface PlayerModelInfo {
  heightMeters: number;
  jointCount: number;
  rootJointName: string | null;
  clipNames: string[];
}

export interface LoadedPlayerModel {
  /** ワールド移動・回転を適用するルートグループ（接地Y=0・正面+Z） */
  root: THREE.Group;
  /** GLB から読み込まれたモデル本体 */
  model: THREE.Group;
  /** アニメーションミキサー */
  mixer: THREE.AnimationMixer;
  /** クリップ名 -> AnimationAction マップ */
  actions: Map<string, THREE.AnimationAction>;
  /** PHASE 5-NPC1: リアル3D NPC / 警察SWAT へ安全リターゲット共有するための生 AnimationClip 配列 */
  rawClips: readonly THREE.AnimationClip[];
  /** 読み込み時のメタ情報 */
  info: PlayerModelInfo;
  /** GPU リソース解放 */
  dispose: () => void;
}

/**
 * PHASE 5-FIX5a: Three.js GLTFLoader はノード名からコロン等の予約文字（`[]:./`）を
 * `PropertyBinding.sanitizeNodeName` で除去するため（例: `mixamorig:Hips` -> `mixamorigHips`）、
 * コロン・アンダースコア・ハイフン・ドット・空白・大文字小文字を無視して正規化キーへ変換する。
 */
export function normalizeBoneName(name: string): string {
  return name.replace(/[:_\-\s.]/g, '').toLowerCase();
}

export interface NormalizedBoneLookup {
  /**
   * 論理ボーン名（例: `'Hips'`, `'mixamorig:LeftUpLeg'`, `'LeftHandThumb1'`）から
   * サニタイズ差異を吸収して対応するボーンノードを返す。
   */
  readonly find: (canonicalName: string) => THREE.Object3D | null;
  /** インデックス済みノード総数 */
  readonly indexedCount: number;
}

const RIG_PREFIX_RE = /^(mixamorig\d*|armature|skeleton|root|bip01)$/;

/**
 * PHASE 5-FIX5a: モデル配下の全ノードおよび SkinnedMesh.skeleton.bones を1回だけ走査し、
 * GLTFLoader のボーン名サニタイズや表記揺れに左右されない正規化ボーン検索器を構築する。
 */
export function createNormalizedBoneLookup(
  root: THREE.Object3D,
): NormalizedBoneLookup {
  const byNorm = new Map<string, THREE.Object3D>();

  const register = (obj: THREE.Object3D): void => {
    if (!obj.name) return;
    const key = normalizeBoneName(obj.name);
    if (!key) return;
    const existing = byNorm.get(key);
    if (!existing || (!(existing instanceof THREE.Bone) && obj instanceof THREE.Bone)) {
      byNorm.set(key, obj);
    }
  };

  root.traverse((obj) => {
    register(obj);
    if (obj instanceof THREE.SkinnedMesh && obj.skeleton) {
      const bones = obj.skeleton.bones;
      for (let i = 0; i < bones.length; i += 1) {
        register(bones[i]);
      }
    }
  });

  const find = (canonicalName: string): THREE.Object3D | null => {
    const rawNorm = normalizeBoneName(canonicalName);
    if (!rawNorm) return null;

    const direct = byNorm.get(rawNorm);
    if (direct) return direct;

    const bare = rawNorm.replace(/^mixamorig\d*/, '');
    if (bare !== rawNorm) {
      const bareHit = byNorm.get(bare);
      if (bareHit) return bareHit;
    } else {
      const prefixedHit = byNorm.get(`mixamorig${bare}`);
      if (prefixedHit) return prefixedHit;
    }

    for (const [key, obj] of byNorm) {
      if (key.length > bare.length && key.endsWith(bare)) {
        const prefix = key.slice(0, key.length - bare.length);
        if (RIG_PREFIX_RE.test(prefix)) {
          return obj;
        }
      }
    }

    return null;
  };

  return {
    find,
    indexedCount: byNorm.size,
  };
}

/**
 * 1-B: public/assets/characters/player.glb を読み込み、
 * 正しい身長（約 1.7m）・正面向き（+Z）・接地（Y=0）・PBR 材質で初期化する。
 */
export async function loadPlayerModel(
  maxAnisotropy: number,
): Promise<LoadedPlayerModel> {
  const loader = getGltfLoader();
  const gltf: GLTF = await loader.loadAsync(PLAYER_MODEL_URL);

  const root = new THREE.Group();
  root.name = 'PlayerActorRoot';

  const model = gltf.scene;
  model.name = 'PlayerModelScene';

  // 初期姿勢のバウンディングボックスを計測し、身長 ~1.7m・接地 Y=0 を保証
  model.updateMatrixWorld(true);
  const initialBox = new THREE.Box3().setFromObject(model);
  const initialSize = new THREE.Vector3();
  initialBox.getSize(initialSize);

  if (initialSize.y > 0.01) {
    const heightDiff = Math.abs(initialSize.y - TARGET_PLAYER_HEIGHT_METERS);
    if (heightDiff > 0.02) {
      const scaleFactor = TARGET_PLAYER_HEIGHT_METERS / initialSize.y;
      model.scale.multiplyScalar(scaleFactor);
      model.updateMatrixWorld(true);
    }
  }

  const normalizedBox = new THREE.Box3().setFromObject(model);
  const normalizedSize = new THREE.Vector3();
  normalizedBox.getSize(normalizedSize);

  // 足裏を確実に Y=0 へ接地させる
  if (Number.isFinite(normalizedBox.min.y) && Math.abs(normalizedBox.min.y) > 0.001) {
    model.position.y -= normalizedBox.min.y;
  }

  // メッシュ・マテリアル・骨格情報の整備
  const anisotropy = Math.min(4, Math.max(1, maxAnisotropy));
  let jointCount = 0;
  let rootJointName: string | null = null;

  model.traverse((node: THREE.Object3D) => {
    if (node instanceof THREE.SkinnedMesh) {
      // カメラ接近時にスキニングメッシュがカリングで消えるのを防止
      node.frustumCulled = false;
      if (node.skeleton && node.skeleton.bones.length > jointCount) {
        jointCount = node.skeleton.bones.length;
        rootJointName = node.skeleton.bones[0]?.name ?? null;
      }
    }

    if (node instanceof THREE.Mesh) {
      const materials = Array.isArray(node.material)
        ? node.material
        : [node.material];

      let hasTransparentMaterial = false;
      for (const mat of materials) {
        if (mat instanceof THREE.MeshStandardMaterial) {
          if (mat.transparent) {
            hasTransparentMaterial = true;
          }
          if (mat.map) {
            mat.map.anisotropy = anisotropy;
          }
          if (mat.normalMap) {
            mat.normalMap.anisotropy = anisotropy;
          }
          if (mat.roughnessMap) {
            mat.roughnessMap.anisotropy = anisotropy;
          }
          mat.envMapIntensity = 0.85;
          mat.needsUpdate = true;
        }
      }

      // 透過パーツ（目・眉・口）はシャドウアーティファクト防止のため castShadow を無効化
      node.castShadow = !hasTransparentMaterial;
      node.receiveShadow = true;
    }
  });

  root.add(model);

  const mixer = new THREE.AnimationMixer(model);
  const actions = new Map<string, THREE.AnimationAction>();
  const clipNames: string[] = [];

  for (const clip of gltf.animations) {
    const action = mixer.clipAction(clip);
    actions.set(clip.name, action);
    clipNames.push(clip.name);
  }

  const dispose = () => {
    mixer.stopAllAction();
    mixer.uncacheRoot(model);
    model.traverse((node: THREE.Object3D) => {
      if (node instanceof THREE.Mesh) {
        node.geometry.dispose();
        const mats = Array.isArray(node.material)
          ? node.material
          : [node.material];
        for (const mat of mats) {
          if (mat instanceof THREE.MeshStandardMaterial) {
            mat.map?.dispose();
            mat.normalMap?.dispose();
            mat.roughnessMap?.dispose();
            mat.metalnessMap?.dispose();
            mat.aoMap?.dispose();
            mat.emissiveMap?.dispose();
          }
          mat.dispose();
        }
      }
    });
  };

  return {
    root,
    model,
    mixer,
    actions,
    rawClips: gltf.animations,
    info: {
      heightMeters: Number(normalizedSize.y.toFixed(3)),
      jointCount,
      rootJointName,
      clipNames,
    },
    dispose,
  };
}
