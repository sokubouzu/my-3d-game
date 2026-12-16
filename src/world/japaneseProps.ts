import * as THREE from 'three';
import { getGltfLoader } from '../engine/loaders';
import { CITY_METRICS, type CollisionWorld } from './collisionWorld';
import { sampleRoundedLoopPoints } from './expandedWorld';
import {
  applySharedMetalPbr,
  buildGuardrailInstancedMeshes,
  mergeSimpleGeometries,
  type GuardrailSegmentSpec,
} from './infraGeometry';
import {
  isSharedPbrTexture,
  type SharedPbrTexturePack,
} from './sharedPbrTextures';
import { createRadialGlowTexture } from './streetLights';
import {
  buildRealisticInstancedTrees,
  type TreeSpecies,
  type VegetationTreePlacement,
} from './vegetationSystem';
import {
  registerGuardrailImpactProps,
  type InstancedPropPartSpec,
  type PropImpactSystem,
} from './propImpactSystem';

export interface PropAoAnchorSpecs {
  vendingMachines: ReadonlyArray<{
    id: string;
    x: number;
    z: number;
    yaw: number;
    baseY: number;
  }>;
  signPoles: ReadonlyArray<{
    x: number;
    z: number;
    baseY: number;
    radius: number;
  }>;
  roadSigns: ReadonlyArray<{
    x: number;
    z: number;
    baseY: number;
  }>;
}

export interface JapanesePropsHandle {
  group: THREE.Group;
  getTreePlacements: () => readonly VegetationTreePlacement[];
  getVegetationMaterials: () => readonly THREE.MeshStandardMaterial[];
  getPropAoAnchors: () => PropAoAnchorSpecs;
  setNightFactor: (factor: number) => void;
  dispose: () => void;
}

type SignTheme = 'konbini' | 'izakaya' | 'cafe' | 'parking';
type RoadSignType = 'tomare' | 'speed40' | 'speed60' | 'crosswalk' | 'chevron';

interface VendingSpec {
  id: string;
  x: number;
  z: number;
  yaw: number;
  baseY: number;
  /** 0 = Vending_machine_1, 1 = Vending_machine_2 (shared GLB内2種を交互配置) */
  variant: 0 | 1;
}

interface ShopSignSpec {
  id: string;
  x: number;
  z: number;
  yaw: number;
  baseY: number;
  theme: SignTheme;
  style: 'pylon' | 'facade';
}

interface GuardrailRun {
  id: string;
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  baseY: number;
  hasReflector?: boolean;
}

interface RoadSignSpec {
  id: string;
  x: number;
  z: number;
  yaw: number;
  baseY: number;
  type: RoadSignType;
}

const WHITE_COLOR = new THREE.Color(0xffffff);
const REFLECTOR_EMISSIVE = new THREE.Color(0xffb830);
const UNLIT_COLOR = new THREE.Color(0x000000);
const VENDING_GLB_URL = './assets/props/japanese_inspired_vending_machines.glb';
const VENDING_TARGET_HEIGHT_M = 1.85;

/**
 * PHASE 4-A / 5-G2c / 5-G4c: 日本の街並み装飾プロップ一括構築システム（昼夜ライティング連動・InstancedMesh 最適化）。
 * - 自動販売機（5-G2c: 既存 GLB 2種のジオメトリ/マテリアル共有 InstancedMesh 統一・castShadow=false・夕方/夜発光＆足元こぼれ光）
 * - コンビニ・店舗風の光る袖看板／ファサード看板（5-G4c: 共有512px金属PBR＋庇/フランジ枠・InstancedMesh化・夜間点灯維持）
 * - 日本式W型波型ガードレール（5-G4c: W型押出断面＋丸み袖ビーム＋共有PBR・低め OBB コリジョン完全維持・InstancedMesh）
 * - 日本の道路標識（5-G4c: 止まれ逆三角形・速度40/60円形・案内角丸矩形へ実形状分離＋裏面アルミ＆取付金具・形状別 InstancedMesh）
 * - 街路樹・公園樹木（樹皮＋多層有機樹冠、InstancedMesh、幹コリジョン付き）
 */
export function buildJapaneseStreetProps(
  scene: THREE.Scene,
  collisionWorld: CollisionWorld,
  maxAnisotropy: number,
  sharedVendingTemplatePromise?: Promise<THREE.Group>,
  sharedPbr?: SharedPbrTexturePack,
  propImpactSystem?: PropImpactSystem,
): JapanesePropsHandle {
  const root = new THREE.Group();
  root.name = 'JapaneseStreetPropsRoot';
  scene.add(root);

  let isDisposed = false;
  const aniso = Math.min(4, Math.max(1, maxAnisotropy));
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];
  const sharedInstancedMeshes: THREE.InstancedMesh[] = [];
  const colliderIds: string[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };
  const trackTex = <T extends THREE.Texture>(t: T): T => {
    textures.push(t);
    return t;
  };
  const addCollider = (
    id: string,
    cx: number,
    cz: number,
    width: number,
    depth: number,
    rotationY: number,
    minY: number,
    maxY: number,
  ) => {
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

  // 夜間発光連動対象リスト
  const emissiveDisplayMats: Array<{
    mat: THREE.MeshStandardMaterial;
    dayIntensity: number;
    nightIntensity: number;
  }> = [];
  const nightGlowMeshes: THREE.Object3D[] = [];
  const nightGlowMats: Array<{ mat: THREE.Material; maxOpacity: number }> = [];

  const swY = CITY_METRICS.sidewalkHeight; // 0.12

  // =========================================================================
  // 1. 自動販売機（PHASE 5-G2c: 既存 GLB 2種をジオメトリ・マテリアル共有で 10基 InstancedMesh 統一）
  //    - castShadow = false、VRAM 増分ほぼゼロ、昼夜エミッシブは cityBuilder 共有マテリアルと自動連動
  // =========================================================================
  const vendingSpecs: VendingSpec[] = [
    { id: 'jp_vm_n_west', x: -10.35, z: -38, yaw: Math.PI / 2, baseY: swY, variant: 0 },
    { id: 'jp_vm_n_east', x: 10.35, z: -48, yaw: -Math.PI / 2, baseY: swY, variant: 1 },
    { id: 'jp_vm_s_west', x: -10.35, z: 44, yaw: Math.PI / 2, baseY: swY, variant: 0 },
    { id: 'jp_vm_s_east', x: 10.35, z: 52, yaw: -Math.PI / 2, baseY: swY, variant: 1 },
    { id: 'jp_vm_w_north', x: -36, z: -10.35, yaw: 0, baseY: swY, variant: 0 },
    { id: 'jp_vm_e_south', x: 38, z: 10.35, yaw: Math.PI, baseY: swY, variant: 1 },
    { id: 'jp_vm_park_w', x: 13.4, z: -95.5, yaw: -Math.PI / 2, baseY: 0, variant: 0 },
    { id: 'jp_vm_park_n', x: 61.5, z: -120.6, yaw: Math.PI, baseY: 0, variant: 1 },
    { id: 'jp_vm_plaza_w', x: -29.8, z: 91.5, yaw: Math.PI / 2, baseY: 0, variant: 0 },
    { id: 'jp_vm_plaza_e', x: 28.0, z: 104.0, yaw: -Math.PI / 2, baseY: 0, variant: 1 },
  ];

  // ロード前すり抜け防止のため単体 GLB 実寸（幅約0.98m × 奥行約0.77m × 高1.85m）の OBB を即時登録
  for (const spec of vendingSpecs) {
    addCollider(spec.id, spec.x, spec.z, 0.98, 0.77, spec.yaw, spec.baseY, spec.baseY + VENDING_TARGET_HEIGHT_M);
  }

  // 夕方・夜の前面足元こぼれ光デカール（10基を 1 ドローコール InstancedMesh 化）
  const vmGlowPoolGeo = trackGeo(new THREE.PlaneGeometry(2.4, 2.0));
  vmGlowPoolGeo.rotateX(-Math.PI / 2);
  const vmGlowTex = trackTex(
    createRadialGlowTexture(
      128,
      'rgba(225, 244, 255, 0.78)',
      'rgba(180, 224, 255, 0.32)',
      'rgba(120, 190, 255, 0.0)',
    ),
  );
  const vmGlowPoolMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: vmGlowTex,
      color: 0xdff4ff,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
  );
  nightGlowMats.push({ mat: vmGlowPoolMat, maxOpacity: 0.24 });

  const vmGlowPoolInst = new THREE.InstancedMesh(
    vmGlowPoolGeo,
    vmGlowPoolMat,
    vendingSpecs.length,
  );
  vmGlowPoolInst.name = 'GlbVendingNightGlowPools';
  vmGlowPoolInst.castShadow = false;
  vmGlowPoolInst.receiveShadow = false;
  vmGlowPoolInst.frustumCulled = false;
  vmGlowPoolInst.visible = false;
  const glowDummy = new THREE.Object3D();
  for (let i = 0; i < vendingSpecs.length; i += 1) {
    const spec = vendingSpecs[i];
    const frontOffset = 0.95;
    glowDummy.position.set(
      spec.x + Math.sin(spec.yaw) * frontOffset,
      spec.baseY + 0.025,
      spec.z + Math.cos(spec.yaw) * frontOffset,
    );
    glowDummy.rotation.set(0, spec.yaw, 0);
    glowDummy.scale.set(1, 1, 1);
    glowDummy.updateMatrix();
    vmGlowPoolInst.setMatrixAt(i, glowDummy.matrix);
  }
  vmGlowPoolInst.instanceMatrix.needsUpdate = true;
  root.add(vmGlowPoolInst);
  sharedInstancedMeshes.push(vmGlowPoolInst);
  nightGlowMeshes.push(vmGlowPoolInst);

  // 既存 GLB テンプレート（japanese_inspired_vending_machines.glb）のジオメトリ・マテリアルを直接共有して 10基配置
  const vendingTemplatePromise =
    sharedVendingTemplatePromise ??
    getGltfLoader()
      .loadAsync(VENDING_GLB_URL)
      .then((gltf) => gltf.scene);

  void vendingTemplatePromise
    .then((template) => {
      if (isDisposed) return;

      template.updateMatrixWorld(true);
      const variant0Root = template.getObjectByName('Vending_machine_1') ?? template;
      const variant1Root = template.getObjectByName('Vending_machine_2') ?? variant0Root;
      const variantRoots: readonly [THREE.Object3D, THREE.Object3D] = [
        variant0Root,
        variant1Root,
      ];

      const vendingGroup = new THREE.Group();
      vendingGroup.name = 'Phase5G2cGlbVendingMachines';

      const size = new THREE.Vector3();
      const center = new THREE.Vector3();
      const rotFrontToPlusZ = new THREE.Matrix4().makeRotationY(-Math.PI / 2);
      const scaleMat = new THREE.Matrix4();
      const transMat = new THREE.Matrix4();
      const normMatrix = new THREE.Matrix4();
      const placementMatrix = new THREE.Matrix4();
      const meshLocalNorm = new THREE.Matrix4();
      const finalMatrix = new THREE.Matrix4();
      const placeDummy = new THREE.Object3D();

      for (const variantIdx of [0, 1] as const) {
        const specsForVariant = vendingSpecs.filter((s) => s.variant === variantIdx);
        if (specsForVariant.length === 0) continue;

        const variantRoot = variantRoots[variantIdx];
        const bounds = new THREE.Box3().setFromObject(variantRoot);
        if (bounds.isEmpty()) continue;
        bounds.getSize(size);
        bounds.getCenter(center);
        if (size.y < 1e-4) continue;

        const uniformScale = VENDING_TARGET_HEIGHT_M / size.y;
        // GLB 内の自販機は +X 側が前面ガラスのため、底面中心を原点揃え→高さ 1.85m スケール→Y軸 -90度回転で +Z 前面へ統一
        transMat.makeTranslation(-center.x, -bounds.min.y, -center.z);
        scaleMat.makeScale(uniformScale, uniformScale, uniformScale);
        normMatrix.multiplyMatrices(rotFrontToPlusZ, scaleMat).multiply(transMat);

        // 実測サイズで OBB コライダーを厳密同期（-90度回転により Z->X幅、X->Z奥行）
        const exactWidth = Math.max(0.5, size.z * uniformScale * 0.96);
        const exactDepth = Math.max(0.45, size.x * uniformScale * 0.96);
        const exactHeight = size.y * uniformScale;
        for (const spec of specsForVariant) {
          collisionWorld.upsertCollider(
            spec.id,
            spec.x,
            spec.z,
            exactWidth,
            exactDepth,
            spec.yaw,
            spec.baseY,
            spec.baseY + exactHeight,
          );
        }

        const variantMeshes: THREE.Mesh[] = [];
        variantRoot.traverse((obj) => {
          if (obj instanceof THREE.Mesh && obj.geometry) {
            variantMeshes.push(obj);
          }
        });

        for (const srcMesh of variantMeshes) {
          // ジオメトリ・マテリアルをクローンせず直接共有（VRAM 増分ほぼゼロ）
          const inst = new THREE.InstancedMesh(
            srcMesh.geometry,
            srcMesh.material,
            specsForVariant.length,
          );
          inst.name = `GlbVending_v${variantIdx}_${srcMesh.name}`;
          inst.castShadow = false;
          inst.receiveShadow = true;
          inst.frustumCulled = false;

          meshLocalNorm.multiplyMatrices(normMatrix, srcMesh.matrixWorld);

          for (let i = 0; i < specsForVariant.length; i += 1) {
            const spec = specsForVariant[i];
            placeDummy.position.set(spec.x, spec.baseY, spec.z);
            placeDummy.rotation.set(0, spec.yaw, 0);
            placeDummy.scale.set(1, 1, 1);
            placeDummy.updateMatrix();
            placementMatrix.copy(placeDummy.matrix);

            finalMatrix.multiplyMatrices(placementMatrix, meshLocalNorm);
            inst.setMatrixAt(i, finalMatrix);
          }
          inst.instanceMatrix.needsUpdate = true;
          vendingGroup.add(inst);
          sharedInstancedMeshes.push(inst);
        }
      }

      if (vendingGroup.children.length > 0) {
        root.add(vendingGroup);
      }
    })
    .catch((err: unknown) => {
      console.warn('[JapaneseProps] Failed to attach shared GLB vending machines:', err);
    });

  // =========================================================================
  // 2. コンビニ・店舗風の光る袖看板／ファサード看板（夕方・夜に点灯）
  // =========================================================================
  const shopSigns: ShopSignSpec[] = [
    // コンビニ風ポール袖看板（4方向商業角・駅前広場・外周合流付近）
    { id: 'sign_konbini_nw', x: -11.4, z: -12.0, yaw: Math.PI / 2, baseY: swY, theme: 'konbini', style: 'pylon' },
    { id: 'sign_konbini_se', x: 11.2, z: 32.0, yaw: -Math.PI / 2, baseY: swY, theme: 'konbini', style: 'pylon' },
    { id: 'sign_izakaya_nw', x: -11.4, z: -26.5, yaw: Math.PI / 2, baseY: swY, theme: 'izakaya', style: 'pylon' },
    { id: 'sign_cafe_sw', x: -11.2, z: 30.0, yaw: Math.PI / 2, baseY: swY, theme: 'cafe', style: 'pylon' },
    { id: 'sign_parking_ne', x: 42.0, z: -11.0, yaw: 0, baseY: swY, theme: 'parking', style: 'pylon' },
    { id: 'sign_konbini_plaza', x: 34.5, z: 85.0, yaw: 0, baseY: 0, theme: 'konbini', style: 'pylon' },
    // 店舗ファサード横長看板
    { id: 'facade_konbini_sw', x: -30.0, z: 11.2, yaw: Math.PI, baseY: swY, theme: 'konbini', style: 'facade' },
    { id: 'facade_cafe_ne', x: 28.0, z: -11.2, yaw: 0, baseY: swY, theme: 'cafe', style: 'facade' },
    { id: 'facade_izakaya_nw_ext', x: -62.0, z: -87.0, yaw: 0, baseY: 0, theme: 'izakaya', style: 'facade' },
    { id: 'facade_konbini_se_ext', x: 64.0, z: 87.0, yaw: Math.PI, baseY: 0, theme: 'konbini', style: 'facade' },
  ];

  const signPoleMat = trackMat(
    applySharedMetalPbr(
      new THREE.MeshStandardMaterial({
        color: 0x424a54,
        roughness: sharedPbr ? 0.92 : 0.42,
        metalness: 0.7,
      }),
      sharedPbr,
      0.44,
      0.86,
    ),
  );
  const signFrameMat = trackMat(
    applySharedMetalPbr(
      new THREE.MeshStandardMaterial({
        color: 0x2b323b,
        roughness: sharedPbr ? 0.9 : 0.45,
        metalness: 0.58,
      }),
      sharedPbr,
      0.36,
      0.84,
    ),
  );

  const pylonFaceMats: Record<SignTheme, THREE.MeshStandardMaterial> = {
    konbini: createShopSignMaterial('konbini', 'pylon', aniso, trackTex, trackMat),
    izakaya: createShopSignMaterial('izakaya', 'pylon', aniso, trackTex, trackMat),
    cafe: createShopSignMaterial('cafe', 'pylon', aniso, trackTex, trackMat),
    parking: createShopSignMaterial('parking', 'pylon', aniso, trackTex, trackMat),
  };
  const facadeFaceMats: Record<SignTheme, THREE.MeshStandardMaterial> = {
    konbini: createShopSignMaterial('konbini', 'facade', aniso, trackTex, trackMat),
    izakaya: createShopSignMaterial('izakaya', 'facade', aniso, trackTex, trackMat),
    cafe: createShopSignMaterial('cafe', 'facade', aniso, trackTex, trackMat),
    parking: createShopSignMaterial('parking', 'facade', aniso, trackTex, trackMat),
  };
  for (const theme of ['konbini', 'izakaya', 'cafe', 'parking'] as const) {
    emissiveDisplayMats.push({
      mat: pylonFaceMats[theme],
      dayIntensity: 0.03,
      nightIntensity: 1.15,
    });
    emissiveDisplayMats.push({
      mat: facadeFaceMats[theme],
      dayIntensity: 0.03,
      nightIntensity: 1.1,
    });
  }

  const signHaloTex = trackTex(
    createRadialGlowTexture(
      128,
      'rgba(255, 245, 220, 0.95)',
      'rgba(255, 220, 165, 0.36)',
      'rgba(255, 180, 100, 0.0)',
    ),
  );
  const signHaloMat = trackMat(
    new THREE.SpriteMaterial({
      map: signHaloTex,
      color: 0xfff0d4,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: true,
    }),
  );
  nightGlowMats.push({ mat: signHaloMat, maxOpacity: 0.32 });

  // 5-G4c: 店舗看板の支柱フランジ・取付ブラケット・雨除け庇リップを結合＋InstancedMesh 化（44 DC -> 11 DC）
  const pylonPoleGeo = trackGeo(createPylonPoleAssemblyGeometry());
  const pylonBoxGeo = trackGeo(createSignCabinetGeometry(0.24, 2.2, 0.96, true));
  const pylonFaceGeo = trackGeo(new THREE.PlaneGeometry(0.88, 2.1));

  const facadeLegGeo = trackGeo(createFacadeLegAssemblyGeometry());
  const facadeBoxGeo = trackGeo(createSignCabinetGeometry(4.8, 1.05, 0.28, false));
  const facadeFaceGeo = trackGeo(new THREE.PlaneGeometry(4.65, 0.94));

  const pylonSigns = shopSigns.filter((s) => s.style === 'pylon');
  const facadeSigns = shopSigns.filter((s) => s.style === 'facade');

  const pylonPoleInst = new THREE.InstancedMesh(
    pylonPoleGeo,
    signPoleMat,
    pylonSigns.length,
  );
  const pylonBoxInst = new THREE.InstancedMesh(
    pylonBoxGeo,
    signFrameMat,
    pylonSigns.length,
  );
  const facadeLegInst = new THREE.InstancedMesh(
    facadeLegGeo,
    signPoleMat,
    facadeSigns.length * 2,
  );
  const facadeBoxInst = new THREE.InstancedMesh(
    facadeBoxGeo,
    signFrameMat,
    facadeSigns.length,
  );

  for (const inst of [pylonPoleInst, pylonBoxInst, facadeLegInst, facadeBoxInst]) {
    inst.castShadow = false;
    inst.receiveShadow = true;
    inst.frustumCulled = false;
    root.add(inst);
    sharedInstancedMeshes.push(inst);
  }

  const pylonFaceBuckets: Record<SignTheme, THREE.Matrix4[]> = {
    konbini: [],
    izakaya: [],
    cafe: [],
    parking: [],
  };
  const facadeFaceBuckets: Record<SignTheme, THREE.Matrix4[]> = {
    konbini: [],
    izakaya: [],
    cafe: [],
    parking: [],
  };

  const mSignBase = new THREE.Matrix4();
  const mSignRot = new THREE.Matrix4();
  const mSignLocal = new THREE.Matrix4();
  const mSignOut = new THREE.Matrix4();
  const signWorldPos = new THREE.Vector3();

  const pylonSignBindings: Array<{
    id: string;
    theme: SignTheme;
    poleWx: number;
    poleWz: number;
    baseY: number;
    idxR: number;
    idxL: number;
    halo: THREE.Sprite;
  }> = [];

  for (let i = 0; i < pylonSigns.length; i += 1) {
    const s = pylonSigns[i];
    mSignBase.makeTranslation(s.x, s.baseY, s.z);
    mSignRot.makeRotationY(s.yaw);
    mSignBase.multiply(mSignRot);

    // 支柱＋フランジ＋取付ブラケット（底面 Y=0, ローカル z=-0.58）
    pylonPoleInst.setMatrixAt(i, mSignBase);

    // 筐体キャビネット＋雨除け庇 (0, 3.5, 0)
    mSignLocal.makeTranslation(0, 3.5, 0);
    mSignOut.multiplyMatrices(mSignBase, mSignLocal);
    pylonBoxInst.setMatrixAt(i, mSignOut);

    // 両面発光アクリルパネル
    const faceBucket = pylonFaceBuckets[s.theme];
    const idxR = faceBucket.length;
    const mFaceR = new THREE.Matrix4()
      .makeTranslation(0.125, 3.5, 0)
      .multiply(new THREE.Matrix4().makeRotationY(Math.PI / 2));
    faceBucket.push(
      new THREE.Matrix4().multiplyMatrices(mSignBase, mFaceR),
    );

    const idxL = faceBucket.length;
    const mFaceL = new THREE.Matrix4()
      .makeTranslation(-0.125, 3.5, 0)
      .multiply(new THREE.Matrix4().makeRotationY(-Math.PI / 2));
    faceBucket.push(
      new THREE.Matrix4().multiplyMatrices(mSignBase, mFaceL),
    );

    signWorldPos.set(0, 3.5, 0).applyMatrix4(mSignBase);
    const halo = new THREE.Sprite(signHaloMat);
    halo.position.copy(signWorldPos);
    halo.scale.set(3.2, 3.2, 1);
    halo.visible = false;
    root.add(halo);
    nightGlowMeshes.push(halo);

    // PHASE 5-QA: ポール実体 (ローカル z = -0.58) のワールド座標に厳密一致させて
    // 看板前の見えない当たり判定とポール本体のすり抜けを同時解消する
    const poleWx = s.x - Math.sin(s.yaw) * 0.58;
    const poleWz = s.z - Math.cos(s.yaw) * 0.58;
    addCollider(s.id, poleWx, poleWz, 0.34, 0.34, 0, s.baseY, s.baseY + 4.6);

    pylonSignBindings.push({
      id: s.id,
      theme: s.theme,
      poleWx,
      poleWz,
      baseY: s.baseY,
      idxR,
      idxL,
      halo,
    });
  }

  let facadeLegIdx = 0;
  for (let i = 0; i < facadeSigns.length; i += 1) {
    const s = facadeSigns[i];
    mSignBase.makeTranslation(s.x, s.baseY, s.z);
    mSignRot.makeRotationY(s.yaw);
    mSignBase.multiply(mSignRot);

    for (const lx of [-2.0, 2.0]) {
      mSignLocal.makeTranslation(lx, 0, 0);
      mSignOut.multiplyMatrices(mSignBase, mSignLocal);
      facadeLegInst.setMatrixAt(facadeLegIdx, mSignOut);
      facadeLegIdx += 1;
    }

    mSignLocal.makeTranslation(0, 3.45, 0);
    mSignOut.multiplyMatrices(mSignBase, mSignLocal);
    facadeBoxInst.setMatrixAt(i, mSignOut);

    const mFaceF = new THREE.Matrix4().makeTranslation(0, 3.45, 0.145);
    facadeFaceBuckets[s.theme].push(
      new THREE.Matrix4().multiplyMatrices(mSignBase, mFaceF),
    );

    const mFaceB = new THREE.Matrix4()
      .makeTranslation(0, 3.45, -0.145)
      .multiply(new THREE.Matrix4().makeRotationY(Math.PI));
    facadeFaceBuckets[s.theme].push(
      new THREE.Matrix4().multiplyMatrices(mSignBase, mFaceB),
    );

    signWorldPos.set(0, 3.45, 0).applyMatrix4(mSignBase);
    const halo = new THREE.Sprite(signHaloMat);
    halo.position.copy(signWorldPos);
    halo.scale.set(4.2, 2.4, 1);
    halo.visible = false;
    root.add(halo);
    nightGlowMeshes.push(halo);

    // PHASE 5-FIX4b: 2本脚ファサード看板（脚間隔 4.0m・上部看板下端 Y=2.93m）の横長1枚OBBを廃止し、
    // 左右の脚柱（実寸径 0.17〜0.35m）ごとに個別コライダー（0.30m × 0.30m）へ分割して脚間（有効幅 3.70m）を通行可能化
    const cosY = Math.cos(s.yaw);
    const sinY = Math.sin(s.yaw);
    addCollider(
      `${s.id}_leg_l`,
      s.x - 2.0 * cosY,
      s.z + 2.0 * sinY,
      0.3,
      0.3,
      s.yaw,
      s.baseY,
      s.baseY + 3.6,
    );
    addCollider(
      `${s.id}_leg_r`,
      s.x + 2.0 * cosY,
      s.z - 2.0 * sinY,
      0.3,
      0.3,
      s.yaw,
      s.baseY,
      s.baseY + 3.6,
    );
  }

  pylonPoleInst.instanceMatrix.needsUpdate = true;
  pylonBoxInst.instanceMatrix.needsUpdate = true;
  facadeLegInst.instanceMatrix.needsUpdate = true;
  facadeBoxInst.instanceMatrix.needsUpdate = true;

  const pylonFaceInstByTheme: Partial<Record<SignTheme, THREE.InstancedMesh>> = {};
  for (const theme of ['konbini', 'izakaya', 'cafe', 'parking'] as const) {
    const pMats = pylonFaceBuckets[theme];
    if (pMats.length > 0) {
      const inst = new THREE.InstancedMesh(
        pylonFaceGeo,
        pylonFaceMats[theme],
        pMats.length,
      );
      inst.castShadow = false;
      inst.receiveShadow = false;
      inst.frustumCulled = false;
      for (let i = 0; i < pMats.length; i += 1) inst.setMatrixAt(i, pMats[i]);
      inst.instanceMatrix.needsUpdate = true;
      root.add(inst);
      sharedInstancedMeshes.push(inst);
      pylonFaceInstByTheme[theme] = inst;
    }
    const fMats = facadeFaceBuckets[theme];
    if (fMats.length > 0) {
      const inst = new THREE.InstancedMesh(
        facadeFaceGeo,
        facadeFaceMats[theme],
        fMats.length,
      );
      inst.castShadow = false;
      inst.receiveShadow = false;
      inst.frustumCulled = false;
      for (let i = 0; i < fMats.length; i += 1) inst.setMatrixAt(i, fMats[i]);
      inst.instanceMatrix.needsUpdate = true;
      root.add(inst);
      sharedInstancedMeshes.push(inst);
    }
  }

  if (propImpactSystem) {
    for (let i = 0; i < pylonSignBindings.length; i += 1) {
      const b = pylonSignBindings[i];
      const faceInst = pylonFaceInstByTheme[b.theme];
      const parts: InstancedPropPartSpec[] = [
        { mesh: pylonPoleInst, index: i },
        { mesh: pylonBoxInst, index: i },
      ];
      if (faceInst) {
        parts.push({ mesh: faceInst, index: b.idxR });
        parts.push({ mesh: faceInst, index: b.idxL });
      }
      propImpactSystem.registerProp({
        colliderId: b.id,
        category: 'sign',
        tier: 'medium',
        kind: 'pole_fall',
        pivotX: b.poleWx,
        pivotY: b.baseY,
        pivotZ: b.poleWz,
        heightMeters: 4.6,
        instancedParts: parts,
        spriteParts: [{ sprite: b.halo, fadeWhenFallen: true }],
      });
    }
  }

  // =========================================================================
  // 3. 日本式 W 型波型ガードレール（歩道境界・外周カーブ、InstancedMesh + 低めコリジョン）
  // =========================================================================
  const guardrailRuns = buildGuardrailLayout(swY);
  const reflectorMat = buildInstancedGuardrails(
    root,
    guardrailRuns,
    sharedPbr,
    trackGeo,
    trackMat,
    sharedInstancedMeshes,
    addCollider,
    propImpactSystem,
  );
  emissiveDisplayMats.push({
    mat: reflectorMat,
    dayIntensity: 0.0,
    nightIntensity: 1.35,
  });

  // =========================================================================
  // 4. 日本の道路標識（止まれ逆三角・速度40/60円形・案内角丸矩形、形状別 InstancedMesh）
  // =========================================================================
  const roadSigns = buildRoadSignLayout(swY);
  const chevronMat = buildJapaneseRoadSigns(
    root,
    roadSigns,
    aniso,
    sharedPbr,
    trackGeo,
    trackMat,
    trackTex,
    sharedInstancedMeshes,
    addCollider,
    propImpactSystem,
  );
  emissiveDisplayMats.push({
    mat: chevronMat,
    dayIntensity: 0.0,
    nightIntensity: 0.95,
  });

  // =========================================================================
  // 5. 街路樹・公園樹木（PHASE 5-G2b: 2種の多層アルファ葉カード＋リアル樹皮PBR InstancedMesh + 幹 OBB コライダー）
  // =========================================================================
  const trees = buildTreeLayout(swY);
  const realisticTrees = buildRealisticInstancedTrees(
    root,
    trees,
    aniso,
    trackGeo,
    trackMat,
    trackTex,
    addCollider,
  );

  // =========================================================================
  // 6. 昼・夕方・夜ライティング連動制御
  // =========================================================================
  let lastNightFactor = -1;
  const setNightFactor = (factor: number): void => {
    const clamped = Math.max(0, Math.min(1, factor));
    if (Math.abs(clamped - lastNightFactor) < 0.004) return;
    lastNightFactor = clamped;

    const isLit = clamped > 0.03;

    for (let i = 0; i < emissiveDisplayMats.length; i += 1) {
      const entry = emissiveDisplayMats[i];
      entry.mat.emissiveIntensity =
        entry.dayIntensity +
        (entry.nightIntensity - entry.dayIntensity) * clamped;
    }

    for (let i = 0; i < nightGlowMats.length; i += 1) {
      const gm = nightGlowMats[i];
      (gm.mat as THREE.MeshBasicMaterial | THREE.SpriteMaterial).opacity =
        clamped * gm.maxOpacity;
    }

    for (let i = 0; i < nightGlowMeshes.length; i += 1) {
      nightGlowMeshes[i].visible = isLit;
    }
  };

  setNightFactor(0);

  // PHASE 5-G4b: 接地影(AOデカール)配置用の単一ソース座標スナップショット
  const signPoleAnchors: Array<{ x: number; z: number; baseY: number; radius: number }> = [];
  for (const s of shopSigns) {
    if (s.style === 'pylon') {
      signPoleAnchors.push({
        x: s.x - Math.sin(s.yaw) * 0.58,
        z: s.z - Math.cos(s.yaw) * 0.58,
        baseY: s.baseY,
        radius: 0.52,
      });
    } else {
      const cosY = Math.cos(s.yaw);
      const sinY = Math.sin(s.yaw);
      for (const lx of [-2.0, 2.0]) {
        signPoleAnchors.push({
          x: s.x + lx * cosY,
          z: s.z - lx * sinY,
          baseY: s.baseY,
          radius: 0.45,
        });
      }
    }
  }

  const propAoAnchors: PropAoAnchorSpecs = {
    vendingMachines: vendingSpecs.map((v) => ({
      id: v.id,
      x: v.x,
      z: v.z,
      yaw: v.yaw,
      baseY: v.baseY,
    })),
    signPoles: signPoleAnchors,
    roadSigns: roadSigns.map((r) => ({
      x: r.x,
      z: r.z,
      baseY: r.baseY,
    })),
  };

  return {
    group: root,
    getTreePlacements: () => trees,
    getVegetationMaterials: () => realisticTrees.vegetationMaterials,
    getPropAoAnchors: () => propAoAnchors,
    setNightFactor,
    dispose: () => {
      isDisposed = true;
      for (const id of colliderIds) {
        collisionWorld.removeCollider(id);
      }
      colliderIds.length = 0;
      scene.remove(root);
      for (const inst of sharedInstancedMeshes) {
        inst.dispose();
      }
      sharedInstancedMeshes.length = 0;
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
      for (const t of textures) {
        if (!isSharedPbrTexture(t)) t.dispose();
      }
      geometries.length = 0;
      materials.length = 0;
      textures.length = 0;
      emissiveDisplayMats.length = 0;
      nightGlowMeshes.length = 0;
      nightGlowMats.length = 0;
    },
  };
}

// ===========================================================================
// ガードレール配置・InstancedMesh 構築
// ===========================================================================

function buildGuardrailLayout(swY: number): GuardrailRun[] {
  const runs: GuardrailRun[] = [];
  const gEdge = 6.35; // 歩道縁石の内側へオフセット（車道端6.0mとの接触回避＆歩道動線7.2..9.5mと非干渉）

  // 1. 内側コア市街地の歩道・車道境界（交差点・横断歩道 ±14.5m、駐車車両ドア付近、および PHASE 5-CITY1 各駐車場出入口を開放）
  // 北通り (z < 0) — Porsche (-4.2, -22) 付近、ne_house_2 駐車出入口 (z=-40..-34)、
  // および PHASE 5-CITY2 北通りコンビニ駐車場出入口 (z=-63.5..-52.5) を開放
  runs.push(
    { id: 'gr_in_nw1a', x0: -gEdge, z0: -76, x1: -gEdge, z1: -63.5, baseY: swY },
    { id: 'gr_in_nw1b', x0: -gEdge, z0: -52.5, x1: -gEdge, z1: -27, baseY: swY },
    { id: 'gr_in_ne1a', x0: gEdge, z0: -76, x1: gEdge, z1: -40, baseY: swY },
    { id: 'gr_in_ne1b', x0: gEdge, z0: -34, x1: gEdge, z1: -21, baseY: swY },
  );
  // 南通り (z > 0) — Innova/Bike、sw_milestone 駐車出入口 (z=45..50.5)、se_house 駐車出入口 (z=19..25.5)、
  // および PHASE 5-CITY2 南通りコンビニ駐車場出入口 (z=64.5..76) を開放
  runs.push(
    { id: 'gr_in_sw1a', x0: -gEdge, z0: 23, x1: -gEdge, z1: 45, baseY: swY },
    { id: 'gr_in_sw1b', x0: -gEdge, z0: 50.5, x1: -gEdge, z1: 76, baseY: swY },
    { id: 'gr_in_se1', x0: gEdge, z0: 25.5, x1: gEdge, z1: 64.5, baseY: swY },
  );
  // 西通り (x < 0) — nw_inakaya 駐車出入口 (x=-31..-25)、PHASE 5-HOME1 マイガレージ車路 (x=-53.5..-46.2)、sw_shoe_store 駐車場入口 (x=-43.5..-33.5) を開放
  runs.push(
    { id: 'gr_in_wn1a', x0: -76, z0: -gEdge, x1: -53.5, z1: -gEdge, baseY: swY },
    { id: 'gr_in_wn1b', x0: -46.2, z0: -gEdge, x1: -31, z1: -gEdge, baseY: swY },
    { id: 'gr_in_ws1a', x0: -76, z0: gEdge, x1: -43.5, z1: gEdge, baseY: swY },
    { id: 'gr_in_ws1b', x0: -33.5, z0: gEdge, x1: -14.5, z1: gEdge, baseY: swY },
  );
  // 東通り (x > 0) — ne_psx_house 駐車出入口 (x=37.5..42.5) と se_psx_house 駐車出入口 (x=23..31.5) を開放
  runs.push(
    { id: 'gr_in_en1a', x0: 14.5, z0: -gEdge, x1: 37.5, z1: -gEdge, baseY: swY },
    { id: 'gr_in_en1b', x0: 42.5, z0: -gEdge, x1: 76, z1: -gEdge, baseY: swY },
    { id: 'gr_in_es1', x0: 31.5, z0: gEdge, x1: 76, z1: gEdge, baseY: swY },
  );

  // 2. 拡張幹線道路（±82..±118m、T字交差点手前にゆとり確保・公園西入口 z=-107..-97 を10m開放、南はロータリーのため省略）
  runs.push(
    { id: 'gr_ext_nw', x0: -gEdge, z0: -118, x1: -gEdge, z1: -82, baseY: 0 },
    { id: 'gr_ext_ne1', x0: gEdge, z0: -118, x1: gEdge, z1: -107, baseY: 0 },
    { id: 'gr_ext_ne2', x0: gEdge, z0: -97, x1: gEdge, z1: -82, baseY: 0 },
    { id: 'gr_ext_wn', x0: -118, z0: -gEdge, x1: -82, z1: -gEdge, baseY: 0 },
    { id: 'gr_ext_ws', x0: -118, z0: gEdge, x1: -82, z1: gEdge, baseY: 0 },
    { id: 'gr_ext_en', x0: 82, z0: -gEdge, x1: 118, z1: -gEdge, baseY: 0 },
    { id: 'gr_ext_es', x0: 82, z0: gEdge, x1: 118, z1: gEdge, baseY: 0 },
  );

  // 3. 外周道路ループの外側ガードレール（16m幅員＋緩やかなR=42m高速コーナー、路肩 0.55m オフセット）
  const ringSpan = CITY_METRICS.outerRingHalfSpan; // 134
  const cornerR = CITY_METRICS.outerRingCornerRadius; // 42
  const halfW = CITY_METRICS.outerRingHalfWidth; // 8.0
  const outerOffset = halfW + 0.55; // 8.55 (外側直線 ±142.55m, 外側カーブ r = 50.55m)
  const innerOffset = -(halfW + 0.55); // -8.55 (内側カーブ r = 33.45m)

  // 外周直線4辺（西外側は新都心接続道路開口、東外側は日本商店街接続道路開口 z∈[-16, +16]、
  // PHASE 6-TRAIN1a: 南外側は中央駅ホーム正面アプローチ x∈[-16, +16] を開放して2分割）
  const straightHalf = ringSpan - cornerR; // 92
  const outEdge = ringSpan + outerOffset; // 142.55
  runs.push(
    { id: 'gr_ring_out_n', x0: -straightHalf, z0: -outEdge, x1: straightHalf, z1: -outEdge, baseY: 0, hasReflector: true },
    { id: 'gr_ring_out_s1', x0: -straightHalf, z0: outEdge, x1: -16, z1: outEdge, baseY: 0, hasReflector: true },
    { id: 'gr_ring_out_s2', x0: 16, z0: outEdge, x1: straightHalf, z1: outEdge, baseY: 0, hasReflector: true },
    { id: 'gr_ring_out_w1', x0: -outEdge, z0: -straightHalf, x1: -outEdge, z1: -16, baseY: 0, hasReflector: true },
    { id: 'gr_ring_out_w2', x0: -outEdge, z0: 16, x1: -outEdge, z1: straightHalf, baseY: 0, hasReflector: true },
    { id: 'gr_ring_out_e1', x0: outEdge, z0: -straightHalf, x1: outEdge, z1: -16, baseY: 0, hasReflector: true },
    { id: 'gr_ring_out_e2', x0: outEdge, z0: 16, x1: outEdge, z1: straightHalf, baseY: 0, hasReflector: true },
  );

  // 外周内側直線（4方向T字交差点 ±16m・公園北入口 x∈[48,62]・西ガソリンスタンド出入口 z∈[-87,-65]・
  // PHASE 5-CITY1 外周駐車場出入口［北西住宅 x∈[-28,-21]・南西店舗 x∈[-74,-62]・南東住宅 x∈[71.5,79.5]］を広く開放）
  const inEdge = ringSpan - outerOffset; // 125.45
  runs.push(
    { id: 'gr_ring_in_n1a', x0: -straightHalf, z0: -inEdge, x1: -28, z1: -inEdge, baseY: 0 },
    { id: 'gr_ring_in_n1b', x0: -21, z0: -inEdge, x1: -16, z1: -inEdge, baseY: 0 },
    { id: 'gr_ring_in_n2', x0: 16, z0: -inEdge, x1: 48, z1: -inEdge, baseY: 0 },
    { id: 'gr_ring_in_n3', x0: 62, z0: -inEdge, x1: straightHalf, z1: -inEdge, baseY: 0 },
    { id: 'gr_ring_in_s1a', x0: -straightHalf, z0: inEdge, x1: -74, z1: inEdge, baseY: 0 },
    { id: 'gr_ring_in_s1b', x0: -62, z0: inEdge, x1: -16, z1: inEdge, baseY: 0 },
    { id: 'gr_ring_in_s2a', x0: 16, z0: inEdge, x1: 71.5, z1: inEdge, baseY: 0 },
    { id: 'gr_ring_in_s2b', x0: 79.5, z0: inEdge, x1: straightHalf, z1: inEdge, baseY: 0 },
    { id: 'gr_ring_in_w1a', x0: -inEdge, z0: -straightHalf, x1: -inEdge, z1: -87, baseY: 0, hasReflector: true },
    { id: 'gr_ring_in_w1b', x0: -inEdge, z0: -65, x1: -inEdge, z1: -16, baseY: 0, hasReflector: true },
    { id: 'gr_ring_in_w2', x0: -inEdge, z0: 16, x1: -inEdge, z1: straightHalf, baseY: 0 },
    { id: 'gr_ring_in_e1', x0: inEdge, z0: -straightHalf, x1: inEdge, z1: -16, baseY: 0 },
    { id: 'gr_ring_in_e2', x0: inEdge, z0: 16, x1: inEdge, z1: straightHalf, baseY: 0 },
  );

  // 外周4コーナー曲線ガードレール（12分割で高速コーナーに沿った滑らかな曲線＋コリジョン）
  const cornerArcSegs = 12;
  const loopArcs = sampleRoundedLoopPoints(ringSpan, cornerR, cornerArcSegs);
  const ptsPerCorner = cornerArcSegs + 1;
  for (let c = 0; c < 4; c += 1) {
    const startIdx = c * ptsPerCorner;
    for (let i = 0; i < ptsPerCorner - 1; i += 1) {
      const p0 = loopArcs[startIdx + i];
      const p1 = loopArcs[startIdx + i + 1];
      runs.push({
        id: `gr_ring_oc_${c}_${i}`,
        x0: p0.x + p0.nx * outerOffset,
        z0: p0.z + p0.nz * outerOffset,
        x1: p1.x + p1.nx * outerOffset,
        z1: p1.z + p1.nz * outerOffset,
        baseY: 0,
        hasReflector: true,
      });
      runs.push({
        id: `gr_ring_ic_${c}_${i}`,
        x0: p0.x + p0.nx * innerOffset,
        z0: p0.z + p0.nz * innerOffset,
        x1: p1.x + p1.nx * innerOffset,
        z1: p1.z + p1.nz * innerOffset,
        baseY: 0,
      });
    }
  }

  return runs;
}

function buildInstancedGuardrails(
  parent: THREE.Group,
  runs: readonly GuardrailRun[],
  sharedPbr: SharedPbrTexturePack | undefined,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  trackMat: <T extends THREE.Material>(m: T) => T,
  ownedInstancedMeshes: THREE.InstancedMesh[],
  addCollider: (
    id: string,
    cx: number,
    cz: number,
    width: number,
    depth: number,
    rotationY: number,
    minY: number,
    maxY: number,
  ) => void,
  propImpactSystem?: PropImpactSystem,
): THREE.MeshStandardMaterial {
  const segments: GuardrailSegmentSpec[] = [];

  for (const r of runs) {
    const dx = r.x1 - r.x0;
    const dz = r.z1 - r.z0;
    const len = Math.hypot(dx, dz);
    if (len < 0.4) continue;
    const ry = Math.atan2(dx, dz);
    const subCount = len > 14.0 ? Math.max(2, Math.round(len / 10.0)) : 1;
    const subLen = len / subCount;

    for (let k = 0; k < subCount; k += 1) {
      const t0 = k / subCount;
      const t1 = (k + 1) / subCount;
      const sx0 = r.x0 + dx * t0;
      const sz0 = r.z0 + dz * t0;
      const sx1 = r.x0 + dx * t1;
      const sz1 = r.z0 + dz * t1;
      const subId = subCount > 1 ? `${r.id}__s${k}` : r.id;

      // 車両が歩道・路外へ乗り上げすぎない低め OBB コライダー（高さ 0.82m < カメラ遮蔽閾値 1.2m）を完全維持
      addCollider(
        subId,
        (sx0 + sx1) * 0.5,
        (sz0 + sz1) * 0.5,
        0.28,
        subLen,
        ry,
        r.baseY,
        r.baseY + 0.82,
      );

      segments.push({
        id: subId,
        x0: sx0,
        y0: r.baseY,
        z0: sz0,
        x1: sx1,
        y1: r.baseY,
        z1: sz1,
        postSpacing: 3.0,
        hasReflector: r.hasReflector,
        reflectorStep: 2,
      });
    }
  }

  const built = buildGuardrailInstancedMeshes(
    parent,
    segments,
    sharedPbr,
    trackGeo,
    trackMat,
    ownedInstancedMeshes,
    {
      namePrefix: 'CityGuardrail',
      postColorHex: 0xd0d7df,
      reflectorEmissiveHex: REFLECTOR_EMISSIVE.getHex(),
    },
  );
  registerGuardrailImpactProps(propImpactSystem, built, 'heavy');
  return built.reflectorMat;
}

// ===========================================================================
// 日本の道路標識（止まれ・制限速度40/60・横断歩道・カーブシェブロン）
// ===========================================================================

function buildRoadSignLayout(swY: number): RoadSignSpec[] {
  const ringSpan = CITY_METRICS.outerRingHalfSpan; // 134
  const cornerR = CITY_METRICS.outerRingCornerRadius; // 42
  const halfW = CITY_METRICS.outerRingHalfWidth; // 8.0
  const ringOuterSign = ringSpan + halfW + 0.95; // 142.95 (外周ガードレール直後の歩道縁)

  const signs: RoadSignSpec[] = [
    // 内側市街地：横断歩道・制限速度40（すべて歩道縁石ライン ±6.45m へ整列し歩道中央を開放）
    { id: 'rs_cw_nw', x: -6.45, z: -12.6, yaw: Math.PI, baseY: swY, type: 'crosswalk' },
    { id: 'rs_cw_se', x: 6.45, z: 12.6, yaw: 0, baseY: swY, type: 'crosswalk' },
    { id: 'rs_cw_sw', x: -12.6, z: 6.45, yaw: -Math.PI / 2, baseY: swY, type: 'crosswalk' },
    { id: 'rs_cw_ne', x: 12.6, z: -6.45, yaw: Math.PI / 2, baseY: swY, type: 'crosswalk' },
    { id: 'rs_spd40_n', x: 6.45, z: -36.0, yaw: 0, baseY: swY, type: 'speed40' },
    { id: 'rs_spd40_s', x: -6.45, z: 36.0, yaw: Math.PI, baseY: swY, type: 'speed40' },
    { id: 'rs_spd40_w', x: -38.0, z: -6.45, yaw: -Math.PI / 2, baseY: swY, type: 'speed40' },
    { id: 'rs_spd40_e', x: 38.0, z: 6.45, yaw: Math.PI / 2, baseY: swY, type: 'speed40' },
    // 拡張T字路合流手前の「止まれ」標識（南側はロータリー車道外縁 r=20.5m の外側 z=124.2 へ配置）
    { id: 'rs_stop_n', x: -6.45, z: -120.5, yaw: 0, baseY: 0, type: 'tomare' },
    { id: 'rs_stop_s', x: 6.45, z: 124.2, yaw: Math.PI, baseY: 0, type: 'tomare' },
    { id: 'rs_stop_w', x: -120.5, z: 6.45, yaw: Math.PI / 2, baseY: 0, type: 'tomare' },
    { id: 'rs_stop_e', x: 120.5, z: -6.45, yaw: -Math.PI / 2, baseY: 0, type: 'tomare' },
    // 外周道路の制限速度60標識
    { id: 'rs_spd60_n', x: -42, z: -ringOuterSign, yaw: Math.PI / 2, baseY: 0, type: 'speed60' },
    { id: 'rs_spd60_s', x: 42, z: ringOuterSign, yaw: -Math.PI / 2, baseY: 0, type: 'speed60' },
    { id: 'rs_spd60_w', x: -ringOuterSign, z: 42, yaw: Math.PI, baseY: 0, type: 'speed60' },
    { id: 'rs_spd60_e', x: ringOuterSign, z: -42, yaw: 0, baseY: 0, type: 'speed60' },
  ];

  // 外周道路4コーナーの外側に視認性抜群の黒黄シェブロン（カーブ誘導標識）を各4基ずつ配置
  const s = ringSpan - cornerR; // 92
  const chevronRadius = cornerR + halfW + 1.1; // 51.1 (コーナー外側ガードレール 50.55m の外側)

  const cornerDefs: ReadonlyArray<{
    cx: number;
    cz: number;
    a0: number;
    a1: number;
  }> = [
    { cx: s, cz: -s, a0: -Math.PI / 2, a1: 0 },
    { cx: s, cz: s, a0: 0, a1: Math.PI / 2 },
    { cx: -s, cz: s, a0: Math.PI / 2, a1: Math.PI },
    { cx: -s, cz: -s, a0: Math.PI, a1: Math.PI * 1.5 },
  ];
  for (let c = 0; c < cornerDefs.length; c += 1) {
    const cd = cornerDefs[c];
    for (let k = 1; k <= 4; k += 1) {
      const t = k / 5;
      const a = cd.a0 + (cd.a1 - cd.a0) * t;
      const nx = Math.cos(a);
      const nz = Math.sin(a);
      const x = cd.cx + nx * chevronRadius;
      const z = cd.cz + nz * chevronRadius;
      // コーナー内側（走行車両側）へ向ける
      const yaw = Math.atan2(-nx, -nz);
      signs.push({
        id: `rs_chev_${c}_${k}`,
        x,
        z,
        yaw,
        baseY: 0,
        type: 'chevron',
      });
    }
  }

  return signs;
}

function buildJapaneseRoadSigns(
  parent: THREE.Group,
  signs: readonly RoadSignSpec[],
  aniso: number,
  sharedPbr: SharedPbrTexturePack | undefined,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  trackMat: <T extends THREE.Material>(m: T) => T,
  trackTex: <T extends THREE.Texture>(t: T) => T,
  ownedInstancedMeshes: THREE.InstancedMesh[],
  addCollider: (
    id: string,
    cx: number,
    cz: number,
    width: number,
    depth: number,
    rotationY: number,
    minY: number,
    maxY: number,
  ) => void,
  propImpactSystem?: PropImpactSystem,
): THREE.MeshStandardMaterial {
  const poleMat = trackMat(
    applySharedMetalPbr(
      new THREE.MeshStandardMaterial({
        color: 0xa4acb6,
        roughness: sharedPbr ? 0.9 : 0.42,
        metalness: 0.72,
      }),
      sharedPbr,
      0.46,
      0.88,
    ),
  );
  // 裏面アルミ板＋Uボルト取付金具（共有512px金属PBR）
  const backMat = trackMat(
    applySharedMetalPbr(
      new THREE.MeshStandardMaterial({
        color: 0xb2bac2,
        roughness: sharedPbr ? 0.88 : 0.48,
        metalness: 0.72,
      }),
      sharedPbr,
      0.38,
      0.88,
    ),
  );

  const tomareMat = createRoadSignPlateMaterial('tomare', aniso, trackTex, trackMat);
  const speed40Mat = createRoadSignPlateMaterial('speed40', aniso, trackTex, trackMat);
  const speed60Mat = createRoadSignPlateMaterial('speed60', aniso, trackTex, trackMat);
  const crosswalkMat = createRoadSignPlateMaterial('crosswalk', aniso, trackTex, trackMat);
  const chevronMat = createRoadSignPlateMaterial('chevron', aniso, trackTex, trackMat);

  // 1. 全32基の亜鉛メッキ標識ポール＋頂部キャップ＋根元カラー（1 DC）
  const poleGeo = trackGeo(createRoadSignPoleGeometry());
  const poleInst = new THREE.InstancedMesh(poleGeo, poleMat, signs.length);
  poleInst.name = 'RoadSignPoles';
  poleInst.castShadow = false;
  poleInst.receiveShadow = true;
  poleInst.frustumCulled = false;

  // 2. 形状別シルエット・ジオメトリ（裏面アルミ板＋Uボルト金具 / 正面反射シート面）
  // 2-A. 「止まれ」逆三角形板（実寸準拠：幅 0.78m × 高 0.68m、角丸 R=0.045m）
  const triHalfW = 0.39;
  const triHalfH = 0.34;
  const triShape = createInvertedTriangleShape(triHalfW, triHalfH, 0.045);
  const triBackGeo = trackGeo(
    createShapedSignBackplateGeometry(triShape, triHalfW, triHalfH, [0.16, -0.08]),
  );
  const triFaceGeo = trackGeo(
    createShapedSignFrontGeometry(triShape, triHalfW, triHalfH),
  );

  // 2-B. 「速度40 / 速度60」円形板（直径 0.68m）
  const circleR = 0.34;
  const circleShape = new THREE.Shape();
  circleShape.absarc(0, 0, circleR, 0, Math.PI * 2, false);
  const circleBackGeo = trackGeo(
    createShapedSignBackplateGeometry(circleShape, circleR, circleR, [0.16, -0.16]),
  );
  const circleFaceGeo = trackGeo(new THREE.CircleGeometry(circleR - 0.004, 24));

  // 2-C. 「横断歩道」角丸正方案内板（0.66m × 0.66m、角丸 R=0.055m）
  const cwShape = createRoundedRectShape(0.66, 0.66, 0.055);
  const cwBackGeo = trackGeo(
    createShapedSignBackplateGeometry(cwShape, 0.33, 0.33, [0.16, -0.16]),
  );
  const cwFaceGeo = trackGeo(createShapedSignFrontGeometry(cwShape, 0.33, 0.33));

  // 2-D. 「カーブシェブロン」角丸横長誘導板（0.86m × 0.64m、角丸 R=0.048m）
  const chevShape = createRoundedRectShape(0.86, 0.64, 0.048);
  const chevBackGeo = trackGeo(
    createShapedSignBackplateGeometry(chevShape, 0.43, 0.32, [0.15, -0.15]),
  );
  const chevFaceGeo = trackGeo(
    createShapedSignFrontGeometry(chevShape, 0.43, 0.32),
  );

  type BackKind = 'tri' | 'circle' | 'cw' | 'chev';
  const backBuckets: Record<BackKind, THREE.Matrix4[]> = {
    tri: [],
    circle: [],
    cw: [],
    chev: [],
  };

  const faceBuckets: Record<RoadSignType, THREE.Matrix4[]> = {
    tomare: [],
    speed40: [],
    speed60: [],
    crosswalk: [],
    chevron: [],
  };

  const signBindings: Array<{
    spec: RoadSignSpec;
    poleH: number;
    poleIdx: number;
    backKind: BackKind;
    backIdx: number;
    faceIdx: number;
  }> = [];

  const dummy = new THREE.Object3D();
  const mPlateBase = new THREE.Matrix4();
  const mRotY = new THREE.Matrix4();
  const mFwdBack = new THREE.Matrix4().makeTranslation(0, 0, 0.052);
  const mFwdFace = new THREE.Matrix4().makeTranslation(0, 0, 0.062);

  for (let i = 0; i < signs.length; i += 1) {
    const s = signs[i];
    const poleH = s.type === 'chevron' ? 1.55 : 2.75;
    // 底面 Y=0 の単位ポールを poleH / 2.75 でスケーリング
    dummy.position.set(s.x, s.baseY, s.z);
    dummy.rotation.set(0, s.yaw, 0);
    dummy.scale.set(1, poleH / 2.75, 1);
    dummy.updateMatrix();
    poleInst.setMatrixAt(i, dummy.matrix);

    const plateY = s.baseY + (s.type === 'chevron' ? 1.48 : 2.55);
    mPlateBase.makeTranslation(s.x, plateY, s.z);
    mRotY.makeRotationY(s.yaw);
    mPlateBase.multiply(mRotY);

    const backM = new THREE.Matrix4().multiplyMatrices(mPlateBase, mFwdBack);
    const faceM = new THREE.Matrix4().multiplyMatrices(mPlateBase, mFwdFace);

    let backKind: BackKind;
    if (s.type === 'tomare') {
      backKind = 'tri';
    } else if (s.type === 'speed40' || s.type === 'speed60') {
      backKind = 'circle';
    } else if (s.type === 'crosswalk') {
      backKind = 'cw';
    } else {
      backKind = 'chev';
    }

    const backIdx = backBuckets[backKind].length;
    backBuckets[backKind].push(backM);

    const faceIdx = faceBuckets[s.type].length;
    faceBuckets[s.type].push(faceM);

    addCollider(s.id, s.x, s.z, 0.18, 0.18, 0, s.baseY, s.baseY + poleH);

    signBindings.push({
      spec: s,
      poleH,
      poleIdx: i,
      backKind,
      backIdx,
      faceIdx,
    });
  }

  poleInst.instanceMatrix.needsUpdate = true;
  parent.add(poleInst);
  ownedInstancedMeshes.push(poleInst);

  const emitBatch = (
    name: string,
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    matrices: readonly THREE.Matrix4[],
    receiveShadow: boolean,
  ): THREE.InstancedMesh | null => {
    if (matrices.length === 0) return null;
    const inst = new THREE.InstancedMesh(geo, mat, matrices.length);
    inst.name = name;
    inst.castShadow = false;
    inst.receiveShadow = receiveShadow;
    inst.frustumCulled = false;
    for (let i = 0; i < matrices.length; i += 1) {
      inst.setMatrixAt(i, matrices[i]);
    }
    inst.instanceMatrix.needsUpdate = true;
    parent.add(inst);
    ownedInstancedMeshes.push(inst);
    return inst;
  };

  // 裏面アルミ板＋取付金具 形状別 InstancedMesh (4 DC)
  const backInstByKind: Record<BackKind, THREE.InstancedMesh | null> = {
    tri: emitBatch('RoadSignBack_Triangle', triBackGeo, backMat, backBuckets.tri, true),
    circle: emitBatch('RoadSignBack_Circle', circleBackGeo, backMat, backBuckets.circle, true),
    cw: emitBatch('RoadSignBack_RoundedSquare', cwBackGeo, backMat, backBuckets.cw, true),
    chev: emitBatch('RoadSignBack_ChevronRect', chevBackGeo, backMat, backBuckets.chev, true),
  };

  // 正面反射シート面 形状・種別 InstancedMesh (5 DC)
  const faceInstByType: Record<RoadSignType, THREE.InstancedMesh | null> = {
    tomare: emitBatch('RoadSignFace_Tomare', triFaceGeo, tomareMat, faceBuckets.tomare, false),
    speed40: emitBatch('RoadSignFace_Speed40', circleFaceGeo, speed40Mat, faceBuckets.speed40, false),
    speed60: emitBatch('RoadSignFace_Speed60', circleFaceGeo, speed60Mat, faceBuckets.speed60, false),
    crosswalk: emitBatch('RoadSignFace_Crosswalk', cwFaceGeo, crosswalkMat, faceBuckets.crosswalk, false),
    chevron: emitBatch('RoadSignFace_Chevron', chevFaceGeo, chevronMat, faceBuckets.chevron, false),
  };

  if (propImpactSystem) {
    for (let i = 0; i < signBindings.length; i += 1) {
      const b = signBindings[i];
      const parts: InstancedPropPartSpec[] = [{ mesh: poleInst, index: b.poleIdx }];
      const backInst = backInstByKind[b.backKind];
      const faceInst = faceInstByType[b.spec.type];
      if (backInst) parts.push({ mesh: backInst, index: b.backIdx });
      if (faceInst) parts.push({ mesh: faceInst, index: b.faceIdx });
      propImpactSystem.registerProp({
        colliderId: b.spec.id,
        category: 'sign',
        tier: 'light',
        kind: 'pole_fall',
        pivotX: b.spec.x,
        pivotY: b.spec.baseY,
        pivotZ: b.spec.z,
        heightMeters: b.poleH,
        instancedParts: parts,
      });
    }
  }

  return chevronMat;
}

// ===========================================================================
// 街路樹・公園樹木配置（PHASE 5-G2b: 2種の多層アルファ葉カード樹木へ割り当て）
// ===========================================================================

function buildTreeLayout(swY: number): VegetationTreePlacement[] {
  const trees: VegetationTreePlacement[] = [];
  // 葉カード BaseColor 自体が植物緑を持つため、個体差は明るく自然な色相シフトに留める
  const leafTints = [0xffffff, 0xf2fae8, 0xe8f5dc, 0xf8f8e2, 0xe2f0d6];
  let idx = 0;

  const pushTree = (
    x: number,
    z: number,
    baseY: number,
    scale: number,
    hasPit: boolean,
    species: TreeSpecies,
  ) => {
    const tintHex = leafTints[idx % leafTints.length];
    const yaw = ((idx * 137.5) % 360) * (Math.PI / 180);
    trees.push({
      id: `jp_tree_${idx}`,
      x,
      z,
      baseY,
      scale,
      yaw,
      hasPit,
      species,
      tintHex,
    });
    idx += 1;
  };

  // 1. 内側コア市街地の歩道街路樹（ケヤキ風 zelkova：樹冠高めで車道・歩道と完全非干渉）
  const innerStreetCoords: ReadonlyArray<[number, number]> = [
    [-10.4, -50],
    [-10.4, -66],
    [10.4, -42],
    [10.4, -64],
    [-10.4, 52],
    [-10.4, 68],
    [10.4, 38],
    [10.4, 62],
    [-46, -10.4],
    [-64, -10.4],
    [-44, 10.4],
    [-64, 10.4],
    [48, -10.4],
    [66, -10.4],
    [48, 10.4],
    [66, 10.4],
  ];
  for (const [x, z] of innerStreetCoords) {
    pushTree(x, z, swY, 0.92 + (idx % 3) * 0.08, true, 'zelkova');
  }

  // 2. 都市公園エリア（さくら中央公園: x∈[14,96], z∈[-120,-84]、公園大樹 broadleaf を中心に混植）
  //    PHASE 5-QA: 外周遊歩道（z=-114.5 / -89.5, 幅2.8m）への樹木めり込みを解消し、
  //    実寸大遊具・東屋4象限のフットプリント外周へバランス良く再配置
  const parkTreeCoords: ReadonlyArray<[number, number, number]> = [
    [19, -117.6, 1.15],
    [28, -117.6, 1.05],
    [41, -117.6, 1.2],
    [69, -117.6, 1.15],
    [82, -117.6, 1.08],
    [91, -117.6, 1.18],
    [19, -86.4, 1.12],
    [29, -86.4, 1.0],
    [42, -86.4, 1.18],
    [68, -86.4, 1.1],
    [81, -86.4, 1.06],
    [91, -86.4, 1.16],
    [25.5, -110.2, 0.96],
    [43.5, -110.2, 1.05],
    [66.5, -110.2, 1.08],
    [85.6, -110.2, 0.98],
    [25.5, -95.2, 1.04],
    [42.5, -95.2, 0.95],
    [67.0, -95.2, 1.02],
    [84.5, -95.2, 1.1],
  ];
  for (let i = 0; i < parkTreeCoords.length; i += 1) {
    const [x, z, sc] = parkTreeCoords[i];
    const sp: TreeSpecies = i % 4 === 1 ? 'zelkova' : 'broadleaf';
    pushTree(x, z, 0, sc, false, sp);
  }

  // 3. 駅前ロータリー広場（広場周囲のケヤキ並木）
  const plazaTreeCoords: ReadonlyArray<[number, number]> = [
    [-39, 86],
    [-20, 86],
    [20, 86],
    [39, 86],
    [-39, 118],
    [39, 118],
    [38, 104],
  ];
  for (const [x, z] of plazaTreeCoords) {
    pushTree(x, z, 0, 1.02, true, 'zelkova');
  }

  // 4. 外周道路ループ沿いの並木（外側歩道の外縁へ整列、車道クリアランス重視で zelkova）
  const ringSpan = CITY_METRICS.outerRingHalfSpan; // 134
  const outerVerge =
    ringSpan +
    CITY_METRICS.outerRingHalfWidth +
    CITY_METRICS.outerRingOuterSidewalkWidth -
    0.55; // 145.45 (外側歩道 142..146m の外縁)
  for (const coord of [-84, -56, -28, 28, 56, 84]) {
    pushTree(coord, -outerVerge, 0, 1.05 + (idx % 3) * 0.09, true, 'zelkova');
    // PHASE 6-TRAIN1a: 南側中央駅（X∈[-18, +44], Z∈[146, 174]）前面の街路樹(x=-28, +28)は駅舎干渉防止のため除外
    if (coord !== -28 && coord !== 28) {
      pushTree(coord, outerVerge, 0, 1.05 + (idx % 3) * 0.09, true, 'zelkova');
    }
    pushTree(-outerVerge, coord, 0, 1.05 + (idx % 3) * 0.09, true, 'zelkova');
    pushTree(outerVerge, coord, 0, 1.05 + (idx % 3) * 0.09, true, 'zelkova');
  }

  // コーナー外側の街路樹（4コーナー各3本、緑豊かな broadleaf で景観アクセント）
  const s = ringSpan - CITY_METRICS.outerRingCornerRadius; // 92
  const treeArcR =
    CITY_METRICS.outerRingCornerRadius +
    CITY_METRICS.outerRingHalfWidth +
    CITY_METRICS.outerRingOuterSidewalkWidth -
    0.4; // 53.6
  const corners: ReadonlyArray<[number, number, number, number]> = [
    [s, -s, -Math.PI / 2, 0],
    [s, s, 0, Math.PI / 2],
    [-s, s, Math.PI / 2, Math.PI],
    [-s, -s, Math.PI, Math.PI * 1.5],
  ];
  for (const [cx, cz, a0, a1] of corners) {
    for (const f of [0.22, 0.5, 0.78]) {
      const a = a0 + (a1 - a0) * f;
      pushTree(
        cx + Math.cos(a) * treeArcR,
        cz + Math.sin(a) * treeArcR,
        0,
        1.12,
        false,
        'broadleaf',
      );
    }
  }

  return trees;
}

// ===========================================================================
// テクスチャ生成ユーティリティ（看板・道路標識）
// ===========================================================================

function createShopSignMaterial(
  theme: SignTheme,
  style: 'pylon' | 'facade',
  aniso: number,
  trackTex: <T extends THREE.Texture>(t: T) => T,
  trackMat: <T extends THREE.Material>(m: T) => T,
): THREE.MeshStandardMaterial {
  const canvas = document.createElement('canvas');
  canvas.width = style === 'facade' ? 512 : 256;
  canvas.height = style === 'facade' ? 128 : 512;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    const w = canvas.width;
    const h = canvas.height;
    if (theme === 'konbini') {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, w, h);
      if (style === 'facade') {
        // 日本のコンビニ風トリコロール帯
        ctx.fillStyle = '#f97316';
        ctx.fillRect(0, 8, w, 18);
        ctx.fillStyle = '#16a34a';
        ctx.fillRect(0, 30, w, 22);
        ctx.fillStyle = '#dc2626';
        ctx.fillRect(0, h - 22, w, 14);
        ctx.fillStyle = '#0f172a';
        ctx.font = 'bold 42px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('24H  MART  コンビニ', w * 0.5, h * 0.62);
      } else {
        ctx.fillStyle = '#f97316';
        ctx.fillRect(0, 16, w, 32);
        ctx.fillStyle = '#16a34a';
        ctx.fillRect(0, 56, w, 36);
        ctx.fillStyle = '#dc2626';
        ctx.fillRect(0, h - 56, w, 32);
        ctx.fillStyle = '#0f172a';
        ctx.font = 'bold 54px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('24H', w * 0.5, 175);
        ctx.fillStyle = '#15803d';
        ctx.font = 'bold 44px sans-serif';
        ctx.fillText('MART', w * 0.5, 255);
        ctx.fillStyle = '#334155';
        ctx.font = 'bold 34px sans-serif';
        ctx.fillText('酒・たばこ', w * 0.5, 345);
        ctx.fillText('ATM', w * 0.5, 405);
      }
    } else if (theme === 'izakaya') {
      ctx.fillStyle = '#b91c1c';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 10;
      ctx.strokeRect(10, 10, w - 20, h - 20);
      ctx.fillStyle = '#fef9c3';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      if (style === 'facade') {
        ctx.font = 'bold 48px sans-serif';
        ctx.fillText('お食事処  ・  ラーメン  居酒屋', w * 0.5, h * 0.52);
      } else {
        ctx.font = 'bold 64px sans-serif';
        const chars = ['居', '酒', '屋', '味', '処'];
        for (let i = 0; i < chars.length; i += 1) {
          ctx.fillText(chars[i], w * 0.5, 78 + i * 88);
        }
      }
    } else if (theme === 'cafe') {
      ctx.fillStyle = '#292524';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 8;
      ctx.strokeRect(12, 12, w - 24, h - 24);
      ctx.fillStyle = '#fef3c7';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      if (style === 'facade') {
        ctx.font = 'bold 46px sans-serif';
        ctx.fillText('COFFEE & BAKERY  珈琲館', w * 0.5, h * 0.52);
      } else {
        ctx.font = 'bold 48px sans-serif';
        ctx.fillText('CAFE', w * 0.5, 130);
        ctx.fillStyle = '#fbbf24';
        ctx.font = 'bold 54px sans-serif';
        ctx.fillText('珈琲', w * 0.5, 255);
        ctx.fillStyle = '#fef3c7';
        ctx.font = 'bold 34px sans-serif';
        ctx.fillText('BAKERY', w * 0.5, 375);
      }
    } else {
      // parking
      ctx.fillStyle = '#1d4ed8';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 10;
      ctx.strokeRect(12, 12, w - 24, h - 24);
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = 'bold 160px sans-serif';
      ctx.fillText('P', w * 0.5, h * 0.36);
      ctx.fillStyle = '#fde047';
      ctx.font = 'bold 52px sans-serif';
      ctx.fillText('24H 空', w * 0.5, h * 0.72);
    }

    // 5-G4c: 枠内側の微細な汚れ影（アクリル盤面が金属フレームに収まる立体感）
    const edgeGradTop = ctx.createLinearGradient(0, 0, 0, Math.max(14, h * 0.08));
    edgeGradTop.addColorStop(0, 'rgba(15, 20, 28, 0.24)');
    edgeGradTop.addColorStop(1, 'rgba(15, 20, 28, 0.0)');
    ctx.fillStyle = edgeGradTop;
    ctx.fillRect(0, 0, w, Math.max(14, h * 0.08));

    const edgeGradBot = ctx.createLinearGradient(
      0,
      h - Math.max(14, h * 0.08),
      0,
      h,
    );
    edgeGradBot.addColorStop(0, 'rgba(15, 20, 28, 0.0)');
    edgeGradBot.addColorStop(1, 'rgba(15, 20, 28, 0.22)');
    ctx.fillStyle = edgeGradBot;
    ctx.fillRect(0, h - Math.max(14, h * 0.08), w, Math.max(14, h * 0.08));
  }

  const tex = trackTex(new THREE.CanvasTexture(canvas));
  tex.anisotropy = aniso;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;

  return trackMat(
    new THREE.MeshStandardMaterial({
      map: tex,
      emissiveMap: tex,
      emissive: WHITE_COLOR.clone(),
      emissiveIntensity: 0.04,
      roughness: 0.28,
      metalness: 0.06,
      envMapIntensity: 0.85,
    }),
  );
}

function createRoadSignPlateMaterial(
  type: RoadSignType,
  aniso: number,
  trackTex: <T extends THREE.Texture>(t: T) => T,
  trackMat: <T extends THREE.Material>(m: T) => T,
): THREE.MeshStandardMaterial {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    const c = size * 0.5;
    if (type === 'tomare') {
      // 5-G4c: 逆三角形ジオメトリへ完全フィット（背景全域を赤ブリードにして外縁黒ずみを完全防止）
      ctx.fillStyle = '#cf1e24';
      ctx.fillRect(0, 0, size, size);

      // 外縁に沿う白い内枠（逆三角形輪郭の内側へ綺麗にインセット）
      ctx.beginPath();
      ctx.moveTo(22, 16);
      ctx.lineTo(size - 22, 16);
      ctx.lineTo(c, size - 24);
      ctx.closePath();
      ctx.lineWidth = 11;
      ctx.lineJoin = 'round';
      ctx.strokeStyle = '#ffffff';
      ctx.stroke();

      // 日本式バイリンガル「止まれ / STOP」
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 46px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('止まれ', c, 78);

      ctx.font = 'bold 28px sans-serif';
      ctx.fillText('STOP', c, 128);
    } else if (type === 'speed40' || type === 'speed60') {
      // 5-G4c: 円形ジオメトリへ完全フィット（外周全面赤ブリード＋白円盤＋濃紺数字）
      ctx.fillStyle = '#cf1e24';
      ctx.fillRect(0, 0, size, size);

      ctx.beginPath();
      ctx.arc(c, c, 126, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.lineWidth = 26;
      ctx.strokeStyle = '#cf1e24';
      ctx.stroke();

      ctx.fillStyle = '#16357a';
      ctx.font = 'bold 108px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(type === 'speed40' ? '40' : '60', c, c + 6);
    } else if (type === 'crosswalk') {
      ctx.fillStyle = '#134aa4';
      ctx.fillRect(0, 0, size, size);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 10;
      traceCanvasRoundedRect(ctx, 12, 12, size - 24, size - 24, 16);
      ctx.stroke();

      // 横断歩道ストライプ＋歩行者アイコン
      ctx.fillStyle = '#ffffff';
      for (let i = 0; i < 4; i += 1) {
        ctx.fillRect(36 + i * 50, 184, 34, 34);
      }
      ctx.beginPath();
      ctx.arc(c, 74, 21, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(c - 14, 100, 28, 52);
      ctx.fillRect(c - 32, 110, 64, 14);
      ctx.fillRect(c - 22, 148, 14, 32);
      ctx.fillRect(c + 8, 148, 14, 32);
    } else {
      // chevron (黒黄カーブ誘導標識)
      ctx.fillStyle = '#f6c416';
      ctx.fillRect(0, 0, size, size);
      ctx.strokeStyle = '#181c22';
      ctx.lineWidth = 10;
      traceCanvasRoundedRect(ctx, 6, 6, size - 12, size - 12, 14);
      ctx.stroke();

      ctx.fillStyle = '#14181e';
      ctx.beginPath();
      ctx.moveTo(46, 24);
      ctx.lineTo(130, 24);
      ctx.lineTo(212, c);
      ctx.lineTo(130, size - 24);
      ctx.lineTo(46, size - 24);
      ctx.lineTo(126, c);
      ctx.closePath();
      ctx.fill();
    }

    // 反射シート特有の微細な上部〜下部の経年トーン勾配（実写馴染み）
    const weatherGrad = ctx.createLinearGradient(0, 0, 0, size);
    weatherGrad.addColorStop(0.0, 'rgba(255, 255, 255, 0.05)');
    weatherGrad.addColorStop(0.75, 'rgba(0, 0, 0, 0.0)');
    weatherGrad.addColorStop(1.0, 'rgba(25, 30, 36, 0.14)');
    ctx.fillStyle = weatherGrad;
    ctx.fillRect(0, 0, size, size);
  }

  const tex = trackTex(new THREE.CanvasTexture(canvas));
  tex.anisotropy = aniso;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;

  return trackMat(
    new THREE.MeshStandardMaterial({
      map: tex,
      emissiveMap: type === 'chevron' ? tex : null,
      emissive: type === 'chevron' ? WHITE_COLOR.clone() : UNLIT_COLOR.clone(),
      emissiveIntensity: 0,
      roughness: 0.34,
      metalness: 0.1,
      envMapIntensity: 0.86,
    }),
  );
}

// ===========================================================================
// 5-G4c: 店舗看板フレーム・道路標識実形状シルエット ジオメトリ生成ヘルパー
// ===========================================================================

function createPylonPoleAssemblyGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  // 主支柱（ローカル z = -0.58, 底面 Y = 0）
  const pole = new THREE.CylinderGeometry(0.08, 0.1, 4.6, 10);
  pole.translate(0, 2.3, -0.58);
  parts.push(pole);

  // 根元アンカーフランジ
  const basePlate = new THREE.CylinderGeometry(0.18, 0.2, 0.06, 8);
  basePlate.translate(0, 0.03, -0.58);
  parts.push(basePlate);

  const collar = new THREE.CylinderGeometry(0.115, 0.15, 0.16, 10);
  collar.translate(0, 0.13, -0.58);
  parts.push(collar);

  // 頂部キャップ
  const cap = new THREE.CylinderGeometry(0.055, 0.088, 0.05, 10);
  cap.translate(0, 4.62, -0.58);
  parts.push(cap);

  // 袖看板筐体との接続鋼製ブラケット 2本
  for (const by of [2.75, 4.25]) {
    const bracket = new THREE.BoxGeometry(0.1, 0.08, 0.24);
    bracket.translate(0, by, -0.52);
    parts.push(bracket);
  }

  return mergeSimpleGeometries(parts, true);
}

function createFacadeLegAssemblyGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  // 主脚柱（底面 Y = 0, 高 3.6m）
  const leg = new THREE.CylinderGeometry(0.075, 0.085, 3.6, 10);
  leg.translate(0, 1.8, 0);
  parts.push(leg);

  // 根元ベースフランジ
  const basePlate = new THREE.CylinderGeometry(0.16, 0.175, 0.055, 8);
  basePlate.translate(0, 0.0275, 0);
  parts.push(basePlate);

  const collar = new THREE.CylinderGeometry(0.1, 0.135, 0.14, 10);
  collar.translate(0, 0.12, 0);
  parts.push(collar);

  // 上部筐体受けサドル
  const saddle = new THREE.BoxGeometry(0.18, 0.12, 0.32);
  saddle.translate(0, 2.94, 0);
  parts.push(saddle);

  return mergeSimpleGeometries(parts, true);
}

function createSignCabinetGeometry(
  w: number,
  h: number,
  d: number,
  isPylon: boolean,
): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  parts.push(new THREE.BoxGeometry(w, h, d));

  // 上部雨除け庇リップ（看板フレームの立体感）
  const topLip = new THREE.BoxGeometry(
    w + (isPylon ? 0.05 : 0.06),
    0.045,
    d + (isPylon ? 0.06 : 0.05),
  );
  topLip.translate(0, h * 0.5 + 0.02, 0);
  parts.push(topLip);

  // 下部水切りトリム
  const botLip = new THREE.BoxGeometry(w + 0.03, 0.032, d + 0.03);
  botLip.translate(0, -h * 0.5 - 0.014, 0);
  parts.push(botLip);

  return mergeSimpleGeometries(parts, true);
}

function createRoadSignPoleGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  // 10角亜鉛メッキ鋼管（底面 Y=0, 基準高 2.75m）
  const pole = new THREE.CylinderGeometry(0.036, 0.042, 2.75, 10);
  pole.translate(0, 1.375, 0);
  parts.push(pole);

  // 根元埋め込みカラー
  const baseCollar = new THREE.CylinderGeometry(0.054, 0.066, 0.08, 10);
  baseCollar.translate(0, 0.04, 0);
  parts.push(baseCollar);

  // 頂部雨除けキャップ
  const topCap = new THREE.CylinderGeometry(0.024, 0.044, 0.035, 10);
  topCap.translate(0, 2.765, 0);
  parts.push(topCap);

  return mergeSimpleGeometries(parts, true);
}

/**
 * 角丸逆三角形シェイプ（日本の「止まれ」標識：CCW 巻で +Z が正面）。
 */
function createInvertedTriangleShape(
  halfW: number,
  halfH: number,
  cornerR: number,
): THREE.Shape {
  const slantLen = Math.hypot(halfW, 2 * halfH);
  const tSlant = cornerR / slantLen;
  const dxSlant = halfW * tSlant;
  const dySlant = 2 * halfH * tSlant;

  const shape = new THREE.Shape();
  // 右上角の手前（右斜辺上）から開始し反時計回り: TR -> TL -> Bottom
  shape.moveTo(halfW - dxSlant, halfH - dySlant);
  shape.quadraticCurveTo(halfW, halfH, halfW - cornerR, halfH);
  shape.lineTo(-halfW + cornerR, halfH);
  shape.quadraticCurveTo(-halfW, halfH, -halfW + dxSlant, halfH - dySlant);
  shape.lineTo(-dxSlant, -halfH + dySlant);
  shape.quadraticCurveTo(0, -halfH, dxSlant, -halfH + dySlant);
  shape.closePath();
  return shape;
}

/**
 * 角丸矩形シェイプ（横断歩道・シェブロン誘導標識：CCW 巻で +Z が正面）。
 */
function createRoundedRectShape(
  width: number,
  height: number,
  radius: number,
): THREE.Shape {
  const hw = width * 0.5;
  const hh = height * 0.5;
  const r = Math.min(radius, hw * 0.45, hh * 0.45);
  const shape = new THREE.Shape();
  shape.moveTo(-hw + r, -hh);
  shape.lineTo(hw - r, -hh);
  shape.quadraticCurveTo(hw, -hh, hw, -hh + r);
  shape.lineTo(hw, hh - r);
  shape.quadraticCurveTo(hw, hh, hw - r, hh);
  shape.lineTo(-hw + r, hh);
  shape.quadraticCurveTo(-hw, hh, -hw, hh - r);
  shape.lineTo(-hw, -hh + r);
  shape.quadraticCurveTo(-hw, -hh, -hw + r, -hh);
  shape.closePath();
  return shape;
}

/**
 * ShapeGeometry / ExtrudeGeometry の生 XY 座標 UV を [0, 1] へ正規化する。
 */
function normalizeShapeUvs(
  geo: THREE.BufferGeometry,
  halfW: number,
  halfH: number,
): void {
  const pos = geo.getAttribute('position');
  const uv = geo.getAttribute('uv');
  if (!pos || !uv) return;
  const invW = 1 / (halfW * 2);
  const invH = 1 / (halfH * 2);
  for (let i = 0; i < pos.count; i += 1) {
    const u = (pos.getX(i) + halfW) * invW;
    const v = (pos.getY(i) + halfH) * invH;
    uv.setXY(i, u, v);
  }
  uv.needsUpdate = true;
}

function createShapedSignFrontGeometry(
  shape: THREE.Shape,
  halfW: number,
  halfH: number,
): THREE.BufferGeometry {
  const geo = new THREE.ShapeGeometry(shape, 8);
  normalizeShapeUvs(geo, halfW, halfH);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * 形状別の裏面アルミ板＋補強リブ＋Uボルト支柱取付金具を 1 ジオメトリへ結合する。
 */
function createShapedSignBackplateGeometry(
  shape: THREE.Shape,
  halfW: number,
  halfH: number,
  clampYs: readonly number[],
): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  // 1. アルミ押出板（厚さ 16mm、中心 z=0 -> z ∈ [-0.008, +0.008]）
  const plate = new THREE.ExtrudeGeometry(shape, {
    depth: 0.016,
    bevelEnabled: false,
    curveSegments: 8,
  });
  plate.translate(0, 0, -0.008);
  normalizeShapeUvs(plate, halfW, halfH);
  parts.push(plate);

  // 2. 裏面水平補強リブ＆Uボルト支柱取付クランプ（支柱中心 z = -0.052 を抱き込む）
  for (const cy of clampYs) {
    const ribW = Math.min(halfW * 1.15, 0.34);
    const rib = new THREE.BoxGeometry(ribW, 0.036, 0.018);
    rib.translate(0, cy, -0.017);
    parts.push(rib);

    const clampBlock = new THREE.BoxGeometry(0.105, 0.044, 0.045);
    clampBlock.translate(0, cy, -0.034);
    parts.push(clampBlock);

    const clampBand = new THREE.CylinderGeometry(0.046, 0.046, 0.038, 10);
    clampBand.translate(0, cy, -0.052);
    parts.push(clampBand);
  }

  return mergeSimpleGeometries(parts, true);
}

function traceCanvasRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}
