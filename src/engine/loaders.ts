import * as THREE from 'three';
import {
  GLTFLoader,
  type GLTFLoaderPlugin,
  type GLTFParser,
} from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { RENDER_CONFIG } from './config';

let sharedDracoLoader: DRACOLoader | null = null;
let sharedGltfLoader: GLTFLoader | null = null;

interface SpecularGlossinessExtJson {
  readonly diffuseFactor?: readonly number[];
  readonly diffuseTexture?: { readonly index?: number };
  readonly glossinessFactor?: number;
}

interface GltfMaterialJson {
  readonly extensions?: {
    readonly KHR_materials_pbrSpecularGlossiness?: SpecularGlossinessExtJson;
  };
}

function getSpecGlossExtension(
  parser: GLTFParser,
  materialIndex: number,
): SpecularGlossinessExtJson | null {
  const json = parser.json as { readonly materials?: readonly GltfMaterialJson[] };
  const matDef = json.materials?.[materialIndex];
  const ext = matDef?.extensions?.KHR_materials_pbrSpecularGlossiness;
  return ext ?? null;
}

/**
 * Three.js r150+ で削除された KHR_materials_pbrSpecularGlossiness 拡張を
 * 標準 MeshStandardMaterial (metallic-roughness) へ安全変換する互換プラグイン。
 * 例: public/assets/bayside/dolphin.glb
 */
function createSpecularGlossinessCompatPlugin(
  parser: GLTFParser,
): GLTFLoaderPlugin {
  return {
    name: 'KHR_materials_pbrSpecularGlossiness',
    getMaterialType(materialIndex: number) {
      return getSpecGlossExtension(parser, materialIndex)
        ? THREE.MeshStandardMaterial
        : null;
    },
    extendMaterialParams(
      materialIndex: number,
      materialParams: Record<string, unknown>,
    ) {
      const ext = getSpecGlossExtension(parser, materialIndex);
      if (!ext) return null;

      const pending: Promise<unknown>[] = [];

      if (Array.isArray(ext.diffuseFactor) && ext.diffuseFactor.length >= 3) {
        const r = Number.isFinite(ext.diffuseFactor[0])
          ? ext.diffuseFactor[0]
          : 1;
        const g = Number.isFinite(ext.diffuseFactor[1])
          ? ext.diffuseFactor[1]
          : 1;
        const b = Number.isFinite(ext.diffuseFactor[2])
          ? ext.diffuseFactor[2]
          : 1;
        materialParams.color = new THREE.Color().setRGB(r, g, b);
        if (
          ext.diffuseFactor.length >= 4 &&
          Number.isFinite(ext.diffuseFactor[3]) &&
          ext.diffuseFactor[3] < 1
        ) {
          materialParams.opacity = ext.diffuseFactor[3];
          materialParams.transparent = true;
        }
      }

      const gloss =
        typeof ext.glossinessFactor === 'number' &&
        Number.isFinite(ext.glossinessFactor)
          ? Math.max(0, Math.min(1, ext.glossinessFactor))
          : 0.65;
      materialParams.metalness = 0.08;
      materialParams.roughness = Math.max(0.25, Math.min(0.85, 1.0 - gloss * 0.65));

      const texIndex = ext.diffuseTexture?.index;
      if (typeof texIndex === 'number' && Number.isFinite(texIndex)) {
        pending.push(
          parser
            .getDependency('texture', texIndex)
            .then((texture) => {
              const tex = texture as THREE.Texture;
              tex.colorSpace = THREE.SRGBColorSpace;
              materialParams.map = tex;
            })
            .catch((err) => {
              console.warn(
                '[loaders] KHR_materials_pbrSpecularGlossiness diffuseTexture load failed:',
                err,
              );
            }),
        );
      }

      return Promise.all(pending).then(() => undefined);
    },
  };
}

/**
 * Colab等でDraco圧縮されたGLBを読み込むための DRACOLoader / GLTFLoader を取得する。
 * デコーダは public/draco/ にローカル配置されたファイルを使用する。
 */
export function getDracoLoader(): DRACOLoader {
  if (!sharedDracoLoader) {
    sharedDracoLoader = new DRACOLoader();
    sharedDracoLoader.setDecoderPath(RENDER_CONFIG.dracoDecoderPath);
    sharedDracoLoader.setDecoderConfig({ type: 'wasm' });
    sharedDracoLoader.preload();
  }
  return sharedDracoLoader;
}

export function getGltfLoader(): GLTFLoader {
  if (!sharedGltfLoader) {
    sharedGltfLoader = new GLTFLoader();
    sharedGltfLoader.setDRACOLoader(getDracoLoader());
    sharedGltfLoader.register(createSpecularGlossinessCompatPlugin);
  }
  return sharedGltfLoader;
}

export function disposeLoaders(): void {
  if (sharedDracoLoader) {
    sharedDracoLoader.dispose();
    sharedDracoLoader = null;
  }
  sharedGltfLoader = null;
}
