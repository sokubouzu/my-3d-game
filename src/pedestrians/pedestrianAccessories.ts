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
  // ヘアシルエット追加（ポニーテール／お団子）
  hairTie: THREE.TorusGeometry;
  ponytailTail: THREE.ConeGeometry;
  ponytailBase: THREE.SphereGeometry;
  hairBun: THREE.SphereGeometry;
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

let sharedGeos: SharedAccessoryGeometries | null = null;
let sharedPhoneBodyMat: THREE.MeshStandardMaterial | null = null;
let sharedPhoneScreenMat: THREE.MeshStandardMaterial | null = null;
let sharedCoffeeCupMat: THREE.MeshStandardMaterial | null = null;
let sharedCoffeeSleeveMat: THREE.MeshStandardMaterial | null = null;
let sharedCoffeeLidMat: THREE.MeshStandardMaterial | null = null;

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

    glassesRim: new THREE.TorusGeometry(0.021, 0.0032, 6, 12),
    glassesLens: new THREE.CircleGeometry(0.019, 10),
    glassesBridge: new THREE.BoxGeometry(0.022, 0.0045, 0.0045),
    glassesTemple: new THREE.BoxGeometry(0.004, 0.0045, 0.095),

    backpackBody: new THREE.BoxGeometry(0.27, 0.34, 0.13),
    backpackTop: new THREE.CylinderGeometry(0.065, 0.065, 0.27, 8),
    backpackPocket: new THREE.BoxGeometry(0.21, 0.13, 0.045),
    backpackStrap: new THREE.TorusGeometry(0.135, 0.018, 6, 12),

    toteBody: new THREE.BoxGeometry(0.10, 0.27, 0.29),
    toteHandle: new THREE.TorusGeometry(0.078, 0.009, 6, 12, Math.PI),

    briefcaseBody: new THREE.BoxGeometry(0.085, 0.26, 0.36),
    briefcaseHandle: new THREE.TorusGeometry(0.048, 0.009, 6, 10, Math.PI),
    briefcaseClasp: new THREE.BoxGeometry(0.092, 0.028, 0.032),

    phoneBody: new THREE.BoxGeometry(0.072, 0.142, 0.011),
    phoneScreen: new THREE.PlaneGeometry(0.062, 0.126),

    coffeeCup: new THREE.CylinderGeometry(0.041, 0.030, 0.125, 10),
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
}

function configureMesh(mesh: THREE.Mesh): THREE.Mesh {
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  return mesh;
}

// ゼロアロケーション計測用スクラッチ
const _headPosScratch = new THREE.Vector3();
const _headTopPosScratch = new THREE.Vector3();
const _colorScratch = new THREE.Color();

export interface AttachedAccessoriesHandle {
  materials: THREE.Material[];
}

/**
 * PHASE 5-NPC1: プール再利用可能な軽量アクセサリーリグ。
 * - 各プール個体ごとに1回だけ共有ジオメトリ小物を正規化ボーン（Head / Spine2 / LeftHand / RightHand）へ構築し、
 *   別プロファイルへ再バインドする際は visible / color 切替のみ（ゼロアロケーション・GC 0）で見た目を瞬時に切り替える。
 */
export class PedestrianAccessoryRig {
  private readonly ownedMaterials: THREE.Material[] = [];

  private readonly capGroup: THREE.Group | null = null;
  private readonly beanieGroup: THREE.Group | null = null;
  private readonly headbandGroup: THREE.Group | null = null;
  private readonly ponytailGroup: THREE.Group | null = null;
  private readonly bunGroup: THREE.Group | null = null;
  private readonly eyewearGroup: THREE.Group | null = null;
  private readonly backpackGroup: THREE.Group | null = null;
  private readonly toteGroup: THREE.Group | null = null;
  private readonly briefcaseGroup: THREE.Group | null = null;
  private readonly phoneGroup: THREE.Group | null = null;
  private readonly coffeeGroup: THREE.Group | null = null;

  private readonly headwearMat: THREE.MeshStandardMaterial;
  private readonly headwearAccentMat: THREE.MeshStandardMaterial;
  private readonly hairAddonMat: THREE.MeshStandardMaterial;
  private readonly hairTieMat: THREE.MeshStandardMaterial;
  private readonly eyewearFrameMat: THREE.MeshStandardMaterial;
  private readonly eyewearLensMat: THREE.MeshStandardMaterial;
  private readonly bagMainMat: THREE.MeshStandardMaterial;
  private readonly bagAccentMat: THREE.MeshStandardMaterial;
  private readonly bagStrapMat: THREE.MeshStandardMaterial;

  private activeHeadwear: PedestrianAccessoryLoadout['headwear'] = 'none';
  private activeHairAddon: PedestrianAccessoryLoadout['hairAddon'] = 'none';
  private raincoatSuppressHead = false;

  constructor(modelRoot: THREE.Object3D) {
    const geos = getSharedGeometries();
    ensureSharedPropMaterials();

    const makeMat = (
      color: number,
      roughness: number,
      metalness = 0.04,
      extra?: Partial<THREE.MeshStandardMaterialParameters>,
    ): THREE.MeshStandardMaterial => {
      const m = new THREE.MeshStandardMaterial({
        color,
        roughness,
        metalness,
        envMapIntensity: 0.78,
        ...extra,
      });
      this.ownedMaterials.push(m);
      return m;
    };

    this.headwearMat = makeMat(0x22385c, 0.85, 0.02);
    this.headwearAccentMat = makeMat(0x1b2c49, 0.86, 0.02);
    this.hairAddonMat = makeMat(0x251d18, 0.74, 0.03);
    this.hairTieMat = makeMat(0x1f2228, 0.78, 0.04);
    this.eyewearFrameMat = makeMat(0x1f2126, 0.32, 0.42);
    this.eyewearLensMat = makeMat(0x1e2b3c, 0.14, 0.22, {
      transparent: true,
      opacity: 0.36,
      side: THREE.DoubleSide,
    });
    this.bagMainMat = makeMat(0x283242, 0.80, 0.05);
    this.bagAccentMat = makeMat(0x695a46, 0.76, 0.08);
    this.bagStrapMat = makeMat(0x1e2024, 0.84, 0.04);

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
      const crown = configureMesh(new THREE.Mesh(geos.capCrown, this.headwearMat));
      crown.position.set(0, 0.118, -0.008);
      crown.scale.set(1.0, 0.88, 1.06);
      cap.add(crown);

      const visor = configureMesh(new THREE.Mesh(geos.capVisor, this.headwearAccentMat));
      visor.position.set(0, 0.124, 0.072);
      visor.rotation.x = 0.14;
      visor.scale.set(1.0, 1.0, 1.18);
      cap.add(visor);

      const btn = configureMesh(new THREE.Mesh(geos.capButton, this.headwearAccentMat));
      btn.position.set(0, 0.205, -0.008);
      cap.add(btn);
      cap.visible = false;
      headAnchor.add(cap);
      this.capGroup = cap;

      // 1b. ニット帽
      const beanie = new THREE.Group();
      beanie.name = 'PedAccessory_beanie';
      const dome = configureMesh(new THREE.Mesh(geos.beanieDome, this.headwearMat));
      dome.position.set(0, 0.118, -0.01);
      dome.scale.set(1.0, 1.02, 1.05);
      beanie.add(dome);

      const cuff = configureMesh(new THREE.Mesh(geos.beanieCuff, this.headwearAccentMat));
      cuff.position.set(0, 0.122, -0.01);
      cuff.rotation.x = Math.PI * 0.5;
      cuff.scale.set(1.0, 1.05, 1.2);
      beanie.add(cuff);

      const pom = configureMesh(new THREE.Mesh(geos.beaniePom, this.headwearAccentMat));
      pom.position.set(0, 0.228, -0.015);
      beanie.add(pom);
      beanie.visible = false;
      headAnchor.add(beanie);
      this.beanieGroup = beanie;

      // 1c. ヘアバンド
      const headband = new THREE.Group();
      headband.name = 'PedAccessory_headband';
      const arc = configureMesh(new THREE.Mesh(geos.headbandArc, this.headwearMat));
      arc.position.set(0, 0.118, 0.008);
      arc.rotation.z = -Math.PI * 0.06;
      arc.rotation.x = -0.22;
      headband.add(arc);
      headband.visible = false;
      headAnchor.add(headband);
      this.headbandGroup = headband;

      // 1d. ポニーテール（髪色同期）
      const ponytail = new THREE.Group();
      ponytail.name = 'PedAccessory_ponytail';
      const tie = configureMesh(new THREE.Mesh(geos.hairTie, this.hairTieMat));
      tie.position.set(0, 0.128, -0.102);
      tie.rotation.x = 0.28;
      ponytail.add(tie);

      const base = configureMesh(new THREE.Mesh(geos.ponytailBase, this.hairAddonMat));
      base.position.set(0, 0.118, -0.122);
      base.scale.set(0.95, 1.15, 1.0);
      ponytail.add(base);

      const tail = configureMesh(new THREE.Mesh(geos.ponytailTail, this.hairAddonMat));
      tail.position.set(0, 0.025, -0.136);
      tail.rotation.x = Math.PI - 0.14;
      ponytail.add(tail);
      ponytail.visible = false;
      headAnchor.add(ponytail);
      this.ponytailGroup = ponytail;

      // 1e. お団子ヘア（髪色同期）
      const bun = new THREE.Group();
      bun.name = 'PedAccessory_bun';
      const bunTie = configureMesh(new THREE.Mesh(geos.hairTie, this.hairTieMat));
      bunTie.position.set(0, 0.165, -0.088);
      bunTie.rotation.x = 0.72;
      bun.add(bunTie);

      const bunSphere = configureMesh(new THREE.Mesh(geos.hairBun, this.hairAddonMat));
      bunSphere.position.set(0, 0.188, -0.105);
      bunSphere.scale.set(1.06, 0.92, 0.96);
      bun.add(bunSphere);
      bun.visible = false;
      headAnchor.add(bun);
      this.bunGroup = bun;

      // 1f. メガネ／サングラス
      const eyewear = new THREE.Group();
      eyewear.name = 'PedAccessory_eyewear';
      const eyeY = 0.092;
      const faceZ = 0.098;
      const eyeOffsetX = 0.032;

      for (const sign of [-1, 1] as const) {
        const rim = configureMesh(new THREE.Mesh(geos.glassesRim, this.eyewearFrameMat));
        rim.position.set(sign * eyeOffsetX, eyeY, faceZ);
        eyewear.add(rim);

        const lens = configureMesh(new THREE.Mesh(geos.glassesLens, this.eyewearLensMat));
        lens.position.set(sign * eyeOffsetX, eyeY, faceZ - 0.002);
        eyewear.add(lens);

        const temple = configureMesh(new THREE.Mesh(geos.glassesTemple, this.eyewearFrameMat));
        temple.position.set(sign * 0.076, eyeY + 0.004, faceZ - 0.048);
        temple.rotation.y = sign * -0.14;
        eyewear.add(temple);
      }
      const bridge = configureMesh(new THREE.Mesh(geos.glassesBridge, this.eyewearFrameMat));
      bridge.position.set(0, eyeY + 0.004, faceZ);
      eyewear.add(bridge);
      eyewear.visible = false;
      headAnchor.add(eyewear);
      this.eyewearGroup = eyewear;
    }

    // 2. 胴体ボーン配下（リュックサック）
    if (spine2Bone) {
      const torsoMeterScale = computeBoneMeterScaleFactor(modelRoot, spine2Bone);
      const torsoAnchor = new THREE.Group();
      torsoAnchor.name = 'NpcTorsoAccessories';
      torsoAnchor.scale.setScalar(torsoMeterScale);
      spine2Bone.add(torsoAnchor);

      const backpack = new THREE.Group();
      backpack.name = 'PedAccessory_backpack';
      const body = configureMesh(new THREE.Mesh(geos.backpackBody, this.bagMainMat));
      body.position.set(0, 0.02, -0.175);
      backpack.add(body);

      const topRoll = configureMesh(new THREE.Mesh(geos.backpackTop, this.bagMainMat));
      topRoll.position.set(0, 0.19, -0.175);
      topRoll.rotation.z = Math.PI * 0.5;
      topRoll.scale.set(1.0, 1.0, 0.85);
      backpack.add(topRoll);

      const pocket = configureMesh(new THREE.Mesh(geos.backpackPocket, this.bagAccentMat));
      pocket.position.set(0, -0.04, -0.245);
      backpack.add(pocket);

      for (const sign of [-1, 1] as const) {
        const strap = configureMesh(new THREE.Mesh(geos.backpackStrap, this.bagStrapMat));
        strap.position.set(sign * 0.125, 0.06, -0.02);
        strap.rotation.y = Math.PI * 0.5;
        strap.scale.set(1.08, 1.24, 0.72);
        backpack.add(strap);
      }

      backpack.visible = false;
      torsoAnchor.add(backpack);
      this.backpackGroup = backpack;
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
      // 持ち手上部が掌中心に合うよう下垂配置（LeftHand +Z = 下方向、+Y = 外側）
      tote.position.set(0.0, 0.06, 0.19);
      tote.rotation.set(Math.PI * 0.5, 0, Math.PI * 0.5);
      const toteBody = configureMesh(new THREE.Mesh(geos.toteBody, this.bagMainMat));
      toteBody.position.set(0, -0.14, 0);
      tote.add(toteBody);
      for (const sign of [-1, 1] as const) {
        const handle = configureMesh(new THREE.Mesh(geos.toteHandle, this.bagAccentMat));
        handle.position.set(sign * 0.04, -0.01, 0);
        handle.rotation.y = Math.PI * 0.5;
        tote.add(handle);
      }
      tote.visible = false;
      leftHandAnchor.add(tote);
      this.toteGroup = tote;

      // 3b. ビジネスブリーフケース
      const briefcase = new THREE.Group();
      briefcase.name = 'PedAccessory_briefcase';
      briefcase.position.set(0.0, 0.06, 0.16);
      briefcase.rotation.set(Math.PI * 0.5, 0, Math.PI * 0.5);
      const caseBody = configureMesh(new THREE.Mesh(geos.briefcaseBody, this.bagMainMat));
      caseBody.position.set(0, -0.15, 0);
      briefcase.add(caseBody);
      const caseHandle = configureMesh(new THREE.Mesh(geos.briefcaseHandle, this.bagStrapMat));
      caseHandle.position.set(0, -0.02, 0);
      caseHandle.rotation.y = Math.PI * 0.5;
      briefcase.add(caseHandle);
      for (const sign of [-1, 1] as const) {
        const clasp = configureMesh(new THREE.Mesh(geos.briefcaseClasp, this.bagAccentMat));
        clasp.position.set(0, -0.06, sign * 0.09);
        briefcase.add(clasp);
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
   * 住民バリエーションの装備・カラーをゼロアロケーションで即座に反映する。
   */
  public applyLoadout(loadout: PedestrianAccessoryLoadout, hairHex: number): void {
    this.activeHeadwear = loadout.headwear;
    this.activeHairAddon = loadout.hairAddon;

    this.headwearMat.color.setHex(loadout.headwearHex);
    _colorScratch.setHex(loadout.headwearHex).multiplyScalar(0.84);
    this.headwearAccentMat.color.copy(_colorScratch);

    this.hairAddonMat.color.setHex(hairHex);

    this.eyewearFrameMat.color.setHex(loadout.glassesHex);
    if (loadout.eyewear === 'sunglasses') {
      this.eyewearLensMat.color.setHex(0x0d1016);
      this.eyewearLensMat.opacity = 0.86;
      this.eyewearLensMat.roughness = 0.08;
    } else {
      this.eyewearLensMat.color.setHex(0x233447);
      this.eyewearLensMat.opacity = 0.30;
      this.eyewearLensMat.roughness = 0.14;
    }

    this.bagMainMat.color.setHex(loadout.bagHex);
    this.bagAccentMat.color.setHex(loadout.bagAccentHex);

    this.syncHeadVisibility();
    if (this.eyewearGroup) {
      this.eyewearGroup.visible = loadout.eyewear !== 'none';
    }
    if (this.backpackGroup) {
      this.backpackGroup.visible = loadout.bag === 'backpack';
    }
    if (this.toteGroup) {
      this.toteGroup.visible =
        loadout.bag === 'tote_bag' || loadout.bag === 'shoulder_bag';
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
    // コーヒーカップと手持ちバッグが左手で同時重なりしないよう自然に切り替え
    if (this.toteGroup) {
      this.toteGroup.visible =
        !showCoffeeCup && (bagKind === 'tote_bag' || bagKind === 'shoulder_bag');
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
  }

  public dispose(): void {
    this.capGroup?.parent?.removeFromParent();
    this.backpackGroup?.parent?.removeFromParent();
    this.toteGroup?.parent?.removeFromParent();
    this.phoneGroup?.parent?.removeFromParent();
    for (let i = 0; i < this.ownedMaterials.length; i += 1) {
      this.ownedMaterials[i].dispose();
    }
    this.ownedMaterials.length = 0;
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
