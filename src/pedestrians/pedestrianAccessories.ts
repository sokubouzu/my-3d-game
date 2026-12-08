import * as THREE from 'three';
import { createNormalizedBoneLookup } from '../player/playerModel';
import { computeBoneMeterScaleFactor } from './pedestrianAnimation';
import type {
  PedestrianAccessoryLoadout,
  PedestrianRigKind,
} from './pedestrianCatalog';

interface SharedAccessoryGeometries {
  // キャップ帽 (メートル空間)
  capCrown: THREE.SphereGeometry;
  capVisor: THREE.CylinderGeometry;
  capButton: THREE.SphereGeometry;
  // ニット帽
  beanieDome: THREE.SphereGeometry;
  beanieCuff: THREE.TorusGeometry;
  beaniePom: THREE.SphereGeometry;
  // ヘアバンド
  headbandArc: THREE.TorusGeometry;
  // ヘアシルエット追加（ポニーテール／お団子／ボブボリューム）
  hairTie: THREE.TorusGeometry;
  ponytailTail: THREE.ConeGeometry;
  ponytailBase: THREE.SphereGeometry;
  hairBun: THREE.SphereGeometry;
  hairBobBack: THREE.SphereGeometry;
  hairBobSide: THREE.SphereGeometry;
  // メガネ／サングラス
  glassesRim: THREE.TorusGeometry;
  glassesLens: THREE.CircleGeometry;
  glassesBridge: THREE.BoxGeometry;
  glassesTemple: THREE.BoxGeometry;
  // リュックサック（Spine2背面）
  backpackBody: THREE.BoxGeometry;
  backpackTop: THREE.CylinderGeometry;
  backpackPocket: THREE.BoxGeometry;
  backpackStrap: THREE.TorusGeometry;
  // ショルダーバッグ（Spine2斜め掛け・腰横ポーチ）
  shoulderBagBody: THREE.BoxGeometry;
  shoulderBagFlap: THREE.BoxGeometry;
  shoulderBagStrap: THREE.TorusGeometry;
  // トートバッグ（LeftHand持ち）
  toteBody: THREE.BoxGeometry;
  toteHandle: THREE.TorusGeometry;
  // ビジネスブリーフケース（LeftHand持ち）
  briefcaseBody: THREE.BoxGeometry;
  briefcaseHandle: THREE.TorusGeometry;
  briefcaseClasp: THREE.BoxGeometry;
  // スマートフォン（RightHand）
  phoneBody: THREE.BoxGeometry;
  phoneScreen: THREE.PlaneGeometry;
  // テイクアウトコーヒーカップ（LeftHand）
  coffeeCup: THREE.CylinderGeometry;
  coffeeSleeve: THREE.CylinderGeometry;
  coffeeLid: THREE.CylinderGeometry;
}

type AccessoryMaterialBucket =
  | 'headwear'
  | 'headwear_accent'
  | 'hair'
  | 'eyewear_frame'
  | 'bag_main'
  | 'bag_accent';

let sharedGeos: SharedAccessoryGeometries | null = null;
let sharedPhoneBodyMat: THREE.MeshStandardMaterial | null = null;
let sharedPhoneScreenMat: THREE.MeshStandardMaterial | null = null;
let sharedCoffeeCupMat: THREE.MeshStandardMaterial | null = null;
let sharedCoffeeSleeveMat: THREE.MeshStandardMaterial | null = null;
let sharedCoffeeLidMat: THREE.MeshStandardMaterial | null = null;
let sharedHairTieMat: THREE.MeshStandardMaterial | null = null;
let sharedBagStrapMat: THREE.MeshStandardMaterial | null = null;
let sharedGlassesLensMat: THREE.MeshStandardMaterial | null = null;
let sharedSunglassesLensMat: THREE.MeshStandardMaterial | null = null;

/**
 * PHASE 5-NPC4: 全 NPC アクター横断の共有アクセサリーマテリアルパレット。
 * - NPC 1体ごとの無制限なマテリアル複製を廃止し、カテゴリ×カラーキー単位で共有再利用する。
 */
const sharedPaletteMaterials = new Map<string, THREE.MeshStandardMaterial>();

function darkenHex(hex: number, factor: number): number {
  const r = Math.max(0, Math.min(255, Math.round(((hex >> 16) & 0xff) * factor)));
  const g = Math.max(0, Math.min(255, Math.round(((hex >> 8) & 0xff) * factor)));
  const b = Math.max(0, Math.min(255, Math.round((hex & 0xff) * factor)));
  return (r << 16) | (g << 8) | b;
}

function getSharedPaletteMaterial(
  bucket: AccessoryMaterialBucket,
  hex: number,
): THREE.MeshStandardMaterial {
  const safeHex = hex & 0xffffff;
  const key = `${bucket}_${safeHex}`;
  const existing = sharedPaletteMaterials.get(key);
  if (existing) return existing;

  let roughness = 0.82;
  let metalness = 0.04;
  if (bucket === 'headwear') {
    roughness = 0.85;
    metalness = 0.02;
  } else if (bucket === 'headwear_accent') {
    roughness = 0.86;
    metalness = 0.02;
  } else if (bucket === 'hair') {
    roughness = 0.74;
    metalness = 0.03;
  } else if (bucket === 'eyewear_frame') {
    roughness = 0.32;
    metalness = 0.42;
  } else if (bucket === 'bag_main') {
    roughness = 0.8;
    metalness = 0.05;
  } else if (bucket === 'bag_accent') {
    roughness = 0.76;
    metalness = 0.08;
  }

  const mat = new THREE.MeshStandardMaterial({
    color: safeHex,
    roughness,
    metalness,
    envMapIntensity: 0.78,
  });
  sharedPaletteMaterials.set(key, mat);
  return mat;
}

function getSharedGeometries(): SharedAccessoryGeometries {
  if (sharedGeos) return sharedGeos;

  // すべて実寸メートル基準（頭部幅 ~0.16m, 頭長 ~0.22m, 胴体幅 ~0.34m）
  sharedGeos = {
    capCrown: new THREE.SphereGeometry(0.098, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.54),
    capVisor: new THREE.CylinderGeometry(
      0.088,
      0.094,
      0.011,
      12,
      1,
      false,
      -Math.PI * 0.42,
      Math.PI * 0.84,
    ),
    capButton: new THREE.SphereGeometry(0.011, 6, 5),

    beanieDome: new THREE.SphereGeometry(0.102, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.58),
    beanieCuff: new THREE.TorusGeometry(0.098, 0.018, 6, 16),
    beaniePom: new THREE.SphereGeometry(0.022, 8, 6),

    headbandArc: new THREE.TorusGeometry(0.098, 0.011, 6, 14, Math.PI * 1.12),

    hairTie: new THREE.TorusGeometry(0.026, 0.008, 6, 10),
    ponytailBase: new THREE.SphereGeometry(0.036, 8, 6),
    ponytailTail: new THREE.ConeGeometry(0.038, 0.19, 8),
    hairBun: new THREE.SphereGeometry(0.052, 10, 8),
    hairBobBack: new THREE.SphereGeometry(0.092, 10, 8),
    hairBobSide: new THREE.SphereGeometry(0.052, 8, 6),

    glassesRim: new THREE.TorusGeometry(0.021, 0.0032, 6, 12),
    glassesLens: new THREE.CircleGeometry(0.019, 10),
    glassesBridge: new THREE.BoxGeometry(0.022, 0.0045, 0.0045),
    glassesTemple: new THREE.BoxGeometry(0.004, 0.0045, 0.095),

    backpackBody: new THREE.BoxGeometry(0.27, 0.34, 0.13),
    backpackTop: new THREE.CylinderGeometry(0.065, 0.065, 0.27, 8),
    backpackPocket: new THREE.BoxGeometry(0.21, 0.13, 0.045),
    backpackStrap: new THREE.TorusGeometry(0.135, 0.018, 6, 12),

    shoulderBagBody: new THREE.BoxGeometry(0.085, 0.21, 0.23),
    shoulderBagFlap: new THREE.BoxGeometry(0.092, 0.09, 0.235),
    shoulderBagStrap: new THREE.TorusGeometry(0.21, 0.011, 6, 16),

    toteBody: new THREE.BoxGeometry(0.1, 0.27, 0.29),
    toteHandle: new THREE.TorusGeometry(0.078, 0.009, 6, 12, Math.PI),

    briefcaseBody: new THREE.BoxGeometry(0.085, 0.26, 0.36),
    briefcaseHandle: new THREE.TorusGeometry(0.048, 0.009, 6, 10, Math.PI),
    briefcaseClasp: new THREE.BoxGeometry(0.092, 0.028, 0.032),

    phoneBody: new THREE.BoxGeometry(0.072, 0.142, 0.011),
    phoneScreen: new THREE.PlaneGeometry(0.062, 0.126),

    coffeeCup: new THREE.CylinderGeometry(0.041, 0.03, 0.125, 10),
    coffeeSleeve: new THREE.CylinderGeometry(0.039, 0.034, 0.048, 10),
    coffeeLid: new THREE.CylinderGeometry(0.043, 0.043, 0.016, 10),
  };

  return sharedGeos;
}

function ensureSharedPropMaterials(): void {
  if (sharedPhoneBodyMat) return;
  sharedPhoneBodyMat = new THREE.MeshStandardMaterial({
    color: 0x1a1e26,
    roughness: 0.32,
    metalness: 0.55,
    envMapIntensity: 0.85,
  });
  sharedPhoneScreenMat = new THREE.MeshStandardMaterial({
    color: 0xdbeafe,
    emissive: new THREE.Color(0x93c5fd),
    emissiveIntensity: 0.55,
    roughness: 0.18,
    metalness: 0.05,
  });
  sharedCoffeeCupMat = new THREE.MeshStandardMaterial({
    color: 0xf4f0e8,
    roughness: 0.78,
    metalness: 0.02,
    envMapIntensity: 0.75,
  });
  sharedCoffeeSleeveMat = new THREE.MeshStandardMaterial({
    color: 0xa67c52,
    roughness: 0.88,
    metalness: 0.0,
    envMapIntensity: 0.7,
  });
  sharedCoffeeLidMat = new THREE.MeshStandardMaterial({
    color: 0x22201e,
    roughness: 0.42,
    metalness: 0.04,
    envMapIntensity: 0.75,
  });
  sharedHairTieMat = new THREE.MeshStandardMaterial({
    color: 0x1f2228,
    roughness: 0.78,
    metalness: 0.04,
    envMapIntensity: 0.78,
  });
  sharedBagStrapMat = new THREE.MeshStandardMaterial({
    color: 0x1e2024,
    roughness: 0.84,
    metalness: 0.04,
    envMapIntensity: 0.78,
  });
  sharedGlassesLensMat = new THREE.MeshStandardMaterial({
    color: 0x233447,
    roughness: 0.14,
    metalness: 0.22,
    envMapIntensity: 0.78,
    transparent: true,
    opacity: 0.3,
    side: THREE.DoubleSide,
  });
  sharedSunglassesLensMat = new THREE.MeshStandardMaterial({
    color: 0x0d1016,
    roughness: 0.08,
    metalness: 0.22,
    envMapIntensity: 0.82,
    transparent: true,
    opacity: 0.86,
    side: THREE.DoubleSide,
  });
}

function configureMesh(mesh: THREE.Mesh): THREE.Mesh {
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  return mesh;
}

// ゼロアロケーション計測用スクラッチ
const _headPosScratch = new THREE.Vector3();
const _headTopPosScratch = new THREE.Vector3();

export interface AttachedAccessoriesHandle {
  materials: THREE.Material[];
}

/**
 * PHASE 5-NPC1 / 5-NPC4: プール再利用可能な軽量アクセサリーリグ（共有ジオメトリ＋共有マテリアルパレット）。
 * - 各プール個体ごとに1回だけ共有ジオメトリ小物を正規化ボーン（Head / Spine2 / LeftHand / RightHand）へ構築し、
 *   別プロファイルへ再バインドする際は共有パレット参照の差し替えと visible 切替のみで瞬時に見た目を変更する。
 * - `castShadow = false`・新規テクスチャ 0・毎フレーム GC 確保 0 を厳守。
 */
export class PedestrianAccessoryRig {
  private readonly capGroup: THREE.Group | null = null;
  private readonly beanieGroup: THREE.Group | null = null;
  private readonly headbandGroup: THREE.Group | null = null;
  private readonly ponytailGroup: THREE.Group | null = null;
  private readonly bunGroup: THREE.Group | null = null;
  private readonly bobVolumeGroup: THREE.Group | null = null;
  private readonly eyewearGroup: THREE.Group | null = null;
  private readonly backpackGroup: THREE.Group | null = null;
  private readonly shoulderBagGroup: THREE.Group | null = null;
  private readonly toteGroup: THREE.Group | null = null;
  private readonly briefcaseGroup: THREE.Group | null = null;
  private readonly phoneGroup: THREE.Group | null = null;
  private readonly coffeeGroup: THREE.Group | null = null;

  // 共有パレット差し替え用メッシュ参照配列（applyLoadout 時ゼロアロケーション）
  private readonly headwearMainMeshes: THREE.Mesh[] = [];
  private readonly headwearAccentMeshes: THREE.Mesh[] = [];
  private readonly hairAddonMeshes: THREE.Mesh[] = [];
  private readonly eyewearFrameMeshes: THREE.Mesh[] = [];
  private readonly eyewearLensMeshes: THREE.Mesh[] = [];
  private readonly bagMainMeshes: THREE.Mesh[] = [];
  private readonly bagAccentMeshes: THREE.Mesh[] = [];

  private activeHeadwear: PedestrianAccessoryLoadout['headwear'] = 'none';
  private activeHairAddon: PedestrianAccessoryLoadout['hairAddon'] = 'none';
  private raincoatSuppressHead = false;

  constructor(modelRoot: THREE.Object3D) {
    const geos = getSharedGeometries();
    ensureSharedPropMaterials();

    const defaultHeadwearMat = getSharedPaletteMaterial('headwear', 0x22385c);
    const defaultHeadwearAccentMat = getSharedPaletteMaterial(
      'headwear_accent',
      darkenHex(0x22385c, 0.84),
    );
    const defaultHairMat = getSharedPaletteMaterial('hair', 0x251d18);
    const defaultEyewearFrameMat = getSharedPaletteMaterial('eyewear_frame', 0x1f2126);
    const defaultBagMainMat = getSharedPaletteMaterial('bag_main', 0x283242);
    const defaultBagAccentMat = getSharedPaletteMaterial('bag_accent', 0x695a46);

    modelRoot.updateMatrixWorld(true);
    const lookup = createNormalizedBoneLookup(modelRoot);

    const headBone = lookup.find('Head');
    const headTopBone = lookup.find('HeadTop_End');
    const spine2Bone = lookup.find('Spine2') ?? lookup.find('Spine1');
    const leftHandBone = lookup.find('LeftHand');
    const rightHandBone = lookup.find('RightHand');

    // 1. 頭部ボーン配下（Head -> HeadTop_End 実寸からミリ単位でフィット）
    if (headBone) {
      const headMeterScale = computeBoneMeterScaleFactor(modelRoot, headBone);
      let headHeightM = 0.225;
      if (headTopBone) {
        headBone.getWorldPosition(_headPosScratch);
        headTopBone.getWorldPosition(_headTopPosScratch);
        const measured = _headTopPosScratch.y - _headPosScratch.y;
        if (Number.isFinite(measured) && measured > 0.14 && measured < 0.34) {
          headHeightM = measured;
        }
      }
      const headFit = headHeightM / 0.225;

      const headAnchor = new THREE.Group();
      headAnchor.name = 'NpcHeadAccessories';
      headAnchor.scale.setScalar(headMeterScale * headFit);
      headBone.add(headAnchor);

      // 1a. キャップ帽
      const cap = new THREE.Group();
      cap.name = 'PedAccessory_cap';
      const crown = configureMesh(new THREE.Mesh(geos.capCrown, defaultHeadwearMat));
      crown.position.set(0, 0.118, -0.008);
      crown.scale.set(1.0, 0.88, 1.06);
      cap.add(crown);
      this.headwearMainMeshes.push(crown);

      const visor = configureMesh(new THREE.Mesh(geos.capVisor, defaultHeadwearAccentMat));
      visor.position.set(0, 0.124, 0.072);
      visor.rotation.x = 0.14;
      visor.scale.set(1.0, 1.0, 1.18);
      cap.add(visor);
      this.headwearAccentMeshes.push(visor);

      const btn = configureMesh(new THREE.Mesh(geos.capButton, defaultHeadwearAccentMat));
      btn.position.set(0, 0.205, -0.008);
      cap.add(btn);
      this.headwearAccentMeshes.push(btn);
      cap.visible = false;
      headAnchor.add(cap);
      this.capGroup = cap;

      // 1b. ニット帽
      const beanie = new THREE.Group();
      beanie.name = 'PedAccessory_beanie';
      const dome = configureMesh(new THREE.Mesh(geos.beanieDome, defaultHeadwearMat));
      dome.position.set(0, 0.118, -0.01);
      dome.scale.set(1.0, 1.02, 1.05);
      beanie.add(dome);
      this.headwearMainMeshes.push(dome);

      const cuff = configureMesh(new THREE.Mesh(geos.beanieCuff, defaultHeadwearAccentMat));
      cuff.position.set(0, 0.122, -0.01);
      cuff.rotation.x = Math.PI * 0.5;
      cuff.scale.set(1.0, 1.05, 1.2);
      beanie.add(cuff);
      this.headwearAccentMeshes.push(cuff);

      const pom = configureMesh(new THREE.Mesh(geos.beaniePom, defaultHeadwearAccentMat));
      pom.position.set(0, 0.228, -0.015);
      beanie.add(pom);
      this.headwearAccentMeshes.push(pom);
      beanie.visible = false;
      headAnchor.add(beanie);
      this.beanieGroup = beanie;

      // 1c. ヘアバンド
      const headband = new THREE.Group();
      headband.name = 'PedAccessory_headband';
      const arc = configureMesh(new THREE.Mesh(geos.headbandArc, defaultHeadwearMat));
      arc.position.set(0, 0.118, 0.008);
      arc.rotation.z = -Math.PI * 0.06;
      arc.rotation.x = -0.22;
      headband.add(arc);
      this.headwearMainMeshes.push(arc);
      headband.visible = false;
      headAnchor.add(headband);
      this.headbandGroup = headband;

      // 1d. ポニーテール（髪色同期）
      const ponytail = new THREE.Group();
      ponytail.name = 'PedAccessory_ponytail';
      const tie = configureMesh(new THREE.Mesh(geos.hairTie, sharedHairTieMat!));
      tie.position.set(0, 0.128, -0.102);
      tie.rotation.x = 0.28;
      ponytail.add(tie);

      const base = configureMesh(new THREE.Mesh(geos.ponytailBase, defaultHairMat));
      base.position.set(0, 0.118, -0.122);
      base.scale.set(0.95, 1.15, 1.0);
      ponytail.add(base);
      this.hairAddonMeshes.push(base);

      const tail = configureMesh(new THREE.Mesh(geos.ponytailTail, defaultHairMat));
      tail.position.set(0, 0.025, -0.136);
      tail.rotation.x = Math.PI - 0.14;
      ponytail.add(tail);
      this.hairAddonMeshes.push(tail);
      ponytail.visible = false;
      headAnchor.add(ponytail);
      this.ponytailGroup = ponytail;

      // 1e. お団子ヘア（髪色同期）
      const bun = new THREE.Group();
      bun.name = 'PedAccessory_bun';
      const bunTie = configureMesh(new THREE.Mesh(geos.hairTie, sharedHairTieMat!));
      bunTie.position.set(0, 0.165, -0.088);
      bunTie.rotation.x = 0.72;
      bun.add(bunTie);

      const bunSphere = configureMesh(new THREE.Mesh(geos.hairBun, defaultHairMat));
      bunSphere.position.set(0, 0.188, -0.105);
      bunSphere.scale.set(1.06, 0.92, 0.96);
      bun.add(bunSphere);
      this.hairAddonMeshes.push(bunSphere);
      bun.visible = false;
      headAnchor.add(bun);
      this.bunGroup = bun;

      // 1e-2. ボブボリュームヘア（PHASE 5-NPC4: 頭部の髪シルエット差を増やす軽量パーツ）
      const bobVolume = new THREE.Group();
      bobVolume.name = 'PedAccessory_bob_volume';
      const bobBack = configureMesh(new THREE.Mesh(geos.hairBobBack, defaultHairMat));
      bobBack.position.set(0, 0.095, -0.048);
      bobBack.scale.set(1.08, 1.16, 0.92);
      bobVolume.add(bobBack);
      this.hairAddonMeshes.push(bobBack);

      for (const sign of [-1, 1] as const) {
        const sideLock = configureMesh(new THREE.Mesh(geos.hairBobSide, defaultHairMat));
        sideLock.position.set(sign * 0.072, 0.068, -0.012);
        sideLock.scale.set(0.72, 1.38, 0.92);
        bobVolume.add(sideLock);
        this.hairAddonMeshes.push(sideLock);
      }
      bobVolume.visible = false;
      headAnchor.add(bobVolume);
      this.bobVolumeGroup = bobVolume;

      // 1f. メガネ／サングラス
      const eyewear = new THREE.Group();
      eyewear.name = 'PedAccessory_eyewear';
      const eyeY = 0.092;
      const faceZ = 0.098;
      const eyeOffsetX = 0.032;

      for (const sign of [-1, 1] as const) {
        const rim = configureMesh(new THREE.Mesh(geos.glassesRim, defaultEyewearFrameMat));
        rim.position.set(sign * eyeOffsetX, eyeY, faceZ);
        eyewear.add(rim);
        this.eyewearFrameMeshes.push(rim);

        const lens = configureMesh(new THREE.Mesh(geos.glassesLens, sharedGlassesLensMat!));
        lens.position.set(sign * eyeOffsetX, eyeY, faceZ - 0.002);
        eyewear.add(lens);
        this.eyewearLensMeshes.push(lens);

        const temple = configureMesh(new THREE.Mesh(geos.glassesTemple, defaultEyewearFrameMat));
        temple.position.set(sign * 0.076, eyeY + 0.004, faceZ - 0.048);
        temple.rotation.y = sign * -0.14;
        eyewear.add(temple);
        this.eyewearFrameMeshes.push(temple);
      }
      const bridge = configureMesh(new THREE.Mesh(geos.glassesBridge, defaultEyewearFrameMat));
      bridge.position.set(0, eyeY + 0.004, faceZ);
      eyewear.add(bridge);
      this.eyewearFrameMeshes.push(bridge);
      eyewear.visible = false;
      headAnchor.add(eyewear);
      this.eyewearGroup = eyewear;
    }

    // 2. 胴体ボーン配下（リュックサック＆斜め掛けショルダーバッグ）
    if (spine2Bone) {
      const torsoMeterScale = computeBoneMeterScaleFactor(modelRoot, spine2Bone);
      const torsoAnchor = new THREE.Group();
      torsoAnchor.name = 'NpcTorsoAccessories';
      torsoAnchor.scale.setScalar(torsoMeterScale);
      spine2Bone.add(torsoAnchor);

      // 2a. リュックサック
      const backpack = new THREE.Group();
      backpack.name = 'PedAccessory_backpack';
      const body = configureMesh(new THREE.Mesh(geos.backpackBody, defaultBagMainMat));
      body.position.set(0, 0.02, -0.175);
      backpack.add(body);
      this.bagMainMeshes.push(body);

      const topRoll = configureMesh(new THREE.Mesh(geos.backpackTop, defaultBagMainMat));
      topRoll.position.set(0, 0.19, -0.175);
      topRoll.rotation.z = Math.PI * 0.5;
      topRoll.scale.set(1.0, 1.0, 0.85);
      backpack.add(topRoll);
      this.bagMainMeshes.push(topRoll);

      const pocket = configureMesh(new THREE.Mesh(geos.backpackPocket, defaultBagAccentMat));
      pocket.position.set(0, -0.04, -0.245);
      backpack.add(pocket);
      this.bagAccentMeshes.push(pocket);

      for (const sign of [-1, 1] as const) {
        const strap = configureMesh(new THREE.Mesh(geos.backpackStrap, sharedBagStrapMat!));
        strap.position.set(sign * 0.125, 0.06, -0.02);
        strap.rotation.y = Math.PI * 0.5;
        strap.scale.set(1.08, 1.24, 0.72);
        backpack.add(strap);
      }

      backpack.visible = false;
      torsoAnchor.add(backpack);
      this.backpackGroup = backpack;

      // 2b. ショルダーバッグ（PHASE 5-NPC4: 胴体斜め掛けストラップ＋腰横ポーチ）
      const shoulderBag = new THREE.Group();
      shoulderBag.name = 'PedAccessory_shoulder_bag';

      const crossStrap = configureMesh(
        new THREE.Mesh(geos.shoulderBagStrap, sharedBagStrapMat!),
      );
      crossStrap.position.set(0.02, -0.02, -0.01);
      crossStrap.rotation.set(0.18, 0.16, -0.58);
      crossStrap.scale.set(0.92, 1.32, 0.68);
      shoulderBag.add(crossStrap);

      const pouch = configureMesh(new THREE.Mesh(geos.shoulderBagBody, defaultBagMainMat));
      pouch.position.set(-0.205, -0.22, -0.03);
      pouch.rotation.z = 0.08;
      shoulderBag.add(pouch);
      this.bagMainMeshes.push(pouch);

      const flap = configureMesh(new THREE.Mesh(geos.shoulderBagFlap, defaultBagAccentMat));
      flap.position.set(-0.212, -0.155, -0.03);
      flap.rotation.z = 0.08;
      shoulderBag.add(flap);
      this.bagAccentMeshes.push(flap);

      shoulderBag.visible = false;
      torsoAnchor.add(shoulderBag);
      this.shoulderBagGroup = shoulderBag;
    }

    // 3. 左手ボーン配下（トートバッグ／ビジネスブリーフケース／テイクアウトコーヒーカップ）
    if (leftHandBone) {
      const lHandScale = computeBoneMeterScaleFactor(modelRoot, leftHandBone);
      const leftHandAnchor = new THREE.Group();
      leftHandAnchor.name = 'NpcLeftHandAccessories';
      leftHandAnchor.scale.setScalar(lHandScale);
      // Mixamo LeftHand ローカル軸: +Y=指先(+X_char), +Z=掌下(-Y_char)
      leftHandBone.add(leftHandAnchor);

      // 3a. トートバッグ
      const tote = new THREE.Group();
      tote.name = 'PedAccessory_tote_bag';
      tote.position.set(0.0, 0.06, 0.19);
      tote.rotation.set(Math.PI * 0.5, 0, Math.PI * 0.5);
      const toteBody = configureMesh(new THREE.Mesh(geos.toteBody, defaultBagMainMat));
      toteBody.position.set(0, -0.14, 0);
      tote.add(toteBody);
      this.bagMainMeshes.push(toteBody);
      for (const sign of [-1, 1] as const) {
        const handle = configureMesh(new THREE.Mesh(geos.toteHandle, defaultBagAccentMat));
        handle.position.set(sign * 0.04, -0.01, 0);
        handle.rotation.y = Math.PI * 0.5;
        tote.add(handle);
        this.bagAccentMeshes.push(handle);
      }
      tote.visible = false;
      leftHandAnchor.add(tote);
      this.toteGroup = tote;

      // 3b. ビジネスブリーフケース
      const briefcase = new THREE.Group();
      briefcase.name = 'PedAccessory_briefcase';
      briefcase.position.set(0.0, 0.06, 0.16);
      briefcase.rotation.set(Math.PI * 0.5, 0, Math.PI * 0.5);
      const caseBody = configureMesh(new THREE.Mesh(geos.briefcaseBody, defaultBagMainMat));
      caseBody.position.set(0, -0.15, 0);
      briefcase.add(caseBody);
      this.bagMainMeshes.push(caseBody);
      const caseHandle = configureMesh(new THREE.Mesh(geos.briefcaseHandle, sharedBagStrapMat!));
      caseHandle.position.set(0, -0.02, 0);
      caseHandle.rotation.y = Math.PI * 0.5;
      briefcase.add(caseHandle);
      for (const sign of [-1, 1] as const) {
        const clasp = configureMesh(new THREE.Mesh(geos.briefcaseClasp, defaultBagAccentMat));
        clasp.position.set(0, -0.06, sign * 0.09);
        briefcase.add(clasp);
        this.bagAccentMeshes.push(clasp);
      }
      briefcase.visible = false;
      leftHandAnchor.add(briefcase);
      this.briefcaseGroup = briefcase;

      // 3c. テイクアウトコーヒーカップ
      const coffee = new THREE.Group();
      coffee.name = 'PedAccessory_coffee_cup';
      coffee.position.set(0.015, 0.072, 0.028);
      coffee.rotation.set(Math.PI * 0.42, 0, 0.18);
      const cup = configureMesh(new THREE.Mesh(geos.coffeeCup, sharedCoffeeCupMat!));
      coffee.add(cup);
      const sleeve = configureMesh(new THREE.Mesh(geos.coffeeSleeve, sharedCoffeeSleeveMat!));
      sleeve.position.y = 0.005;
      coffee.add(sleeve);
      const lid = configureMesh(new THREE.Mesh(geos.coffeeLid, sharedCoffeeLidMat!));
      lid.position.y = 0.066;
      coffee.add(lid);
      coffee.visible = false;
      leftHandAnchor.add(coffee);
      this.coffeeGroup = coffee;
    }

    // 4. 右手ボーン配下（スマートフォン）
    if (rightHandBone) {
      const rHandScale = computeBoneMeterScaleFactor(modelRoot, rightHandBone);
      const rightHandAnchor = new THREE.Group();
      rightHandAnchor.name = 'NpcRightHandAccessories';
      rightHandAnchor.scale.setScalar(rHandScale);
      rightHandBone.add(rightHandAnchor);

      const phone = new THREE.Group();
      phone.name = 'PedSmartphoneProp';
      phone.position.set(0.0, 0.075, 0.026);
      phone.rotation.set(0.25, 0.15, Math.PI * 0.5);
      const body = configureMesh(new THREE.Mesh(geos.phoneBody, sharedPhoneBodyMat!));
      const screen = configureMesh(new THREE.Mesh(geos.phoneScreen, sharedPhoneScreenMat!));
      screen.position.z = 0.0065;
      phone.add(body, screen);
      phone.visible = false;
      rightHandAnchor.add(phone);
      this.phoneGroup = phone;
    }
  }

  /**
   * 住民バリエーションの装備・共有パレットマテリアルを即座に反映する（マテリアル複製 0）。
   */
  public applyLoadout(loadout: PedestrianAccessoryLoadout, hairHex: number): void {
    this.activeHeadwear = loadout.headwear;
    this.activeHairAddon = loadout.hairAddon;

    const hwMat = getSharedPaletteMaterial('headwear', loadout.headwearHex);
    const hwAccentMat = getSharedPaletteMaterial(
      'headwear_accent',
      darkenHex(loadout.headwearHex, 0.84),
    );
    const hairMat = getSharedPaletteMaterial('hair', hairHex);
    const frameMat = getSharedPaletteMaterial('eyewear_frame', loadout.glassesHex);
    const lensMat =
      loadout.eyewear === 'sunglasses'
        ? sharedSunglassesLensMat!
        : sharedGlassesLensMat!;
    const bagMainMat = getSharedPaletteMaterial('bag_main', loadout.bagHex);
    const bagAccentMat = getSharedPaletteMaterial('bag_accent', loadout.bagAccentHex);

    for (let i = 0; i < this.headwearMainMeshes.length; i += 1) {
      this.headwearMainMeshes[i].material = hwMat;
    }
    for (let i = 0; i < this.headwearAccentMeshes.length; i += 1) {
      this.headwearAccentMeshes[i].material = hwAccentMat;
    }
    for (let i = 0; i < this.hairAddonMeshes.length; i += 1) {
      this.hairAddonMeshes[i].material = hairMat;
    }
    for (let i = 0; i < this.eyewearFrameMeshes.length; i += 1) {
      this.eyewearFrameMeshes[i].material = frameMat;
    }
    for (let i = 0; i < this.eyewearLensMeshes.length; i += 1) {
      this.eyewearLensMeshes[i].material = lensMat;
    }
    for (let i = 0; i < this.bagMainMeshes.length; i += 1) {
      this.bagMainMeshes[i].material = bagMainMat;
    }
    for (let i = 0; i < this.bagAccentMeshes.length; i += 1) {
      this.bagAccentMeshes[i].material = bagAccentMat;
    }

    this.syncHeadVisibility();
    if (this.eyewearGroup) {
      this.eyewearGroup.visible = loadout.eyewear !== 'none';
    }
    if (this.backpackGroup) {
      this.backpackGroup.visible = loadout.bag === 'backpack';
    }
    if (this.shoulderBagGroup) {
      this.shoulderBagGroup.visible = loadout.bag === 'shoulder_bag';
    }
    if (this.toteGroup) {
      this.toteGroup.visible = loadout.bag === 'tote_bag';
    }
    if (this.briefcaseGroup) {
      this.briefcaseGroup.visible = loadout.bag === 'briefcase';
    }
  }

  /**
   * 雨天カッパフード展開中のみ帽子・追加ヘアを一時非表示（貫通防止・乾燥で100%復元）。
   */
  public setHeadwearSuppressedForRaincoat(suppressed: boolean): void {
    if (this.raincoatSuppressHead === suppressed) return;
    this.raincoatSuppressHead = suppressed;
    this.syncHeadVisibility();
  }

  /**
   * 行動ステートに応じてスマートフォン・コーヒーカップ（および左手バッグ干渉調整）を動的切替。
   */
  public setDynamicHandProps(
    showSmartphone: boolean,
    showCoffeeCup: boolean,
    bagKind: PedestrianAccessoryLoadout['bag'],
  ): void {
    if (this.phoneGroup) {
      this.phoneGroup.visible = showSmartphone;
    }
    if (this.coffeeGroup) {
      this.coffeeGroup.visible = showCoffeeCup;
    }
    // コーヒーカップと手持ちバッグ（トート／ブリーフケース）が左手で同時重なりしないよう切り替え
    // （ショルダーバッグは胴体掛けのためコーヒーと併用可能）
    if (this.toteGroup) {
      this.toteGroup.visible = !showCoffeeCup && bagKind === 'tote_bag';
    }
    if (this.briefcaseGroup) {
      this.briefcaseGroup.visible = !showCoffeeCup && bagKind === 'briefcase';
    }
  }

  private syncHeadVisibility(): void {
    const allow = !this.raincoatSuppressHead;
    if (this.capGroup) {
      this.capGroup.visible = allow && this.activeHeadwear === 'cap';
    }
    if (this.beanieGroup) {
      this.beanieGroup.visible = allow && this.activeHeadwear === 'beanie';
    }
    if (this.headbandGroup) {
      this.headbandGroup.visible = allow && this.activeHeadwear === 'headband';
    }
    if (this.ponytailGroup) {
      this.ponytailGroup.visible = allow && this.activeHairAddon === 'ponytail';
    }
    if (this.bunGroup) {
      this.bunGroup.visible = allow && this.activeHairAddon === 'bun';
    }
    if (this.bobVolumeGroup) {
      this.bobVolumeGroup.visible = allow && this.activeHairAddon === 'bob_volume';
    }
  }

  public dispose(): void {
    this.capGroup?.parent?.removeFromParent();
    this.backpackGroup?.parent?.removeFromParent();
    this.toteGroup?.parent?.removeFromParent();
    this.phoneGroup?.parent?.removeFromParent();
    // 共有パレットマテリアルは全アクターで再利用するため個別破棄しない
    this.headwearMainMeshes.length = 0;
    this.headwearAccentMeshes.length = 0;
    this.hairAddonMeshes.length = 0;
    this.eyewearFrameMeshes.length = 0;
    this.eyewearLensMeshes.length = 0;
    this.bagMainMeshes.length = 0;
    this.bagAccentMeshes.length = 0;
  }
}

/**
 * 既存インターフェース互換ヘルパー（単発アタッチ用）。
 */
export function attachPedestrianAccessories(
  clonedModel: THREE.Object3D,
  _rigKind: PedestrianRigKind,
  loadout: PedestrianAccessoryLoadout,
  _isChild: boolean,
  hairHex = 0x251d18,
): AttachedAccessoriesHandle {
  const rig = new PedestrianAccessoryRig(clonedModel);
  rig.applyLoadout(loadout, hairHex);
  return { materials: [] };
}
