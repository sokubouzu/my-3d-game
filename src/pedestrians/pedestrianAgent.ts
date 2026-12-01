import * as THREE from 'three';
import type { TrafficLightController } from '../traffic/trafficLights';
import type { TrafficObstacle } from '../traffic/trafficVehicle';
import type { CollisionWorld } from '../world/collisionWorld';
import { isPositionUnderRoof } from '../world/rainShelter';
import { attachPedestrianAccessories } from './pedestrianAccessories';
import type { PedestrianVariation } from './pedestrianCatalog';
import {
  assignPedestrianRainBehavior,
  type PedestrianRainBehavior,
  type PedestrianRainGearRenderer,
  type RaincoatPoseInput,
  type UmbrellaPoseInput,
} from './pedestrianRainGear';
import type { PedestrianConfig } from './pedestrianRoutes';

const BASE_PED_RADIUS = 0.34;
const WALK_ANIM_REF_SPEED = 1.26; // Walk / Walking クリップの標準速度基準 (m/s)
const WAYPOINT_REACH_DIST = 0.45;
const VEHICLE_STOP_DIST = 2.8;
const HUMAN_AVOID_DIST = 1.85;
const HUMAN_STOP_DIST = 0.82;
const CROSSFADE_SEC = 0.22;
const WARDROBE_SHADER_KEY = 'pedestrian-wardrobe-v2';

function normalizeAngle(rad: number): number {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/**
 * 3-B / 3-C / 4-B: 歩道および横断歩道を歩行する単体 AI 歩行者エージェント。
 * - CC0 マルチキャラクター GLB（Quaternius 8種）および Mixamo フォールバック両対応
 * - 年齢層（大人 158〜182cm・細身/標準/がっしり体型 ＋ 子供 125〜135cm）
 * - 頭部・胴体ボーンへの軽量 3D パーツ装着（キャップ帽・ニット帽・メガネ・リュック・ショルダーバッグ）
 * - 服装・肌・髪色の個体別カラーパレット ＋ 個体ごとの歩行速度・歩調/腕振りテンポ差
 * - 信号連動（横断歩道が青のときのみ進入、横断中は対岸まで渡り切る）
 * - プレイヤー・車両・他歩行者への一時停止 / 軽回避 / めり込み防止分離
 */
export class PedestrianAgent {
  public readonly config: PedestrianConfig;
  public readonly variation: PedestrianVariation;
  public readonly root: THREE.Group;
  public readonly heightMeters: number;

  private readonly model: THREE.Object3D;
  private readonly mixer: THREE.AnimationMixer;
  private readonly idleAction: THREE.AnimationAction | null;
  private readonly walkAction: THREE.AnimationAction | null;
  private readonly collisionWorld: CollisionWorld;
  private readonly clonedMaterials: THREE.Material[] = [];
  private readonly pedRadius: number;
  private readonly cruiseSpeedMs: number;
  private readonly cadenceFactor: number;

  private currentWpIdx: number;
  private nextWpIdx: number;
  private inCrosswalk = false;

  private x: number;
  private y: number;
  private z: number;
  private yaw: number;
  private currentSpeed = 0;
  private isWalkingAnim = false;

  // PHASE 5-C1: 接触・衝突時の非グロテスクな転倒／回避リアクション状態
  private reactionKind: 'none' | 'dodge' | 'tumble' = 'none';
  private reactionTimer = 0;
  private reactionDuration = 0;
  private reactionCooldown = 0;
  private knockVelX = 0;
  private knockVelZ = 0;
  private reactionHopY = 0;
  private reactionTiltX = 0;

  // PHASE 5-F2: 生活感のある自然な振る舞い（横断歩道左右確認・店舗/ベンチ前スマホ確認＆見回し・急接近/クラクション驚き回避）
  private readonly headBone: THREE.Object3D | null;
  private readonly torsoBone: THREE.Object3D | null;
  private readonly rightUpperArmBone: THREE.Object3D | null;
  private readonly rightLowerArmBone: THREE.Object3D | null;
  private readonly rightHandBone: THREE.Object3D | null;
  private readonly headwearAccessoryGroup: THREE.Object3D | null;
  private readonly phonePropGroup: THREE.Group | null;
  private readonly tempEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  private readonly tempQuat = new THREE.Quaternion();
  private readonly pacePhaseOffset: number;
  private lifeTimeSec = 0;
  private lingerKind: 'none' | 'phone' | 'gaze' = 'none';
  private lingerTimer = 0;
  private lingerDuration = 0;
  private lingerCooldown = 4.0 + Math.random() * 6.0;
  private lingerLookYaw = 0;
  private crosswalkCheckTimer = 0;
  private headYawCur = 0;
  private headPitchCur = 0;
  private phonePoseBlend = 0;
  private startleTimer = 0;
  private startleCooldown = 0;
  private startleDirX = 0;
  private startleDirZ = 0;
  private startleLookYaw = 0;

  // PHASE 5-F3a: 個体ID固定の雨天反応（傘50%・カッパ20%・傘なし急ぎ足30%）＆濡れ質感キャッシュ
  public readonly rainBehavior: PedestrianRainBehavior;
  private rainGearBlend = 0;
  private rainWetness = 0;
  private rainForwardLean = 0;
  private lastAppliedRainVisual = -1;
  private readonly trackedRainMaterials: Array<{
    mat: THREE.MeshStandardMaterial;
    category: 'hair' | 'top' | 'bottom' | 'skin' | 'other';
    baseColor: THREE.Color;
    baseRoughness: number;
    baseEnvMapIntensity: number;
  }> = [];
  private readonly raincoatTintColor = new THREE.Color();
  private readonly wetColorScratch = new THREE.Color();
  private readonly worldPosScratch = new THREE.Vector3();
  private readonly worldHeadPosScratch = new THREE.Vector3();
  private readonly worldHeadQuatScratch = new THREE.Quaternion();
  private readonly umbrellaPoseScratch: UmbrellaPoseInput = {
    visible: false,
    handX: 0,
    handY: 0,
    handZ: 0,
    yaw: 0,
    pitchTilt: 0,
    rollTilt: 0,
    scale: 1,
    colorHex: 0xffffff,
    isTranslucent: false,
  };
  private readonly raincoatPoseScratch: RaincoatPoseInput = {
    visible: false,
    torsoX: 0,
    torsoY: 0,
    torsoZ: 0,
    torsoYaw: 0,
    torsoScaleX: 1,
    torsoScaleY: 1,
    torsoScaleZ: 1,
    headX: 0,
    headY: 0,
    headZ: 0,
    headQuat: new THREE.Quaternion(),
    headScale: 1,
    colorHex: 0xffffff,
    isTranslucent: false,
  };

  private readonly obstacleSnapshot: TrafficObstacle;

  private static sharedPhoneBodyGeo: THREE.BoxGeometry | null = null;
  private static sharedPhoneScreenGeo: THREE.PlaneGeometry | null = null;
  private static sharedPhoneBodyMat: THREE.MeshStandardMaterial | null = null;
  private static sharedPhoneScreenMat: THREE.MeshStandardMaterial | null = null;

  private static createLightweightPhoneProp(isQuaternius: boolean): THREE.Group {
    if (!PedestrianAgent.sharedPhoneBodyGeo) {
      PedestrianAgent.sharedPhoneBodyGeo = new THREE.BoxGeometry(0.08, 0.148, 0.014);
      PedestrianAgent.sharedPhoneScreenGeo = new THREE.PlaneGeometry(0.068, 0.13);
      PedestrianAgent.sharedPhoneBodyMat = new THREE.MeshStandardMaterial({
        color: 0x181c24,
        roughness: 0.35,
        metalness: 0.55,
      });
      PedestrianAgent.sharedPhoneScreenMat = new THREE.MeshStandardMaterial({
        color: 0xdbeafe,
        emissive: new THREE.Color(0x93c5fd),
        emissiveIntensity: 0.65,
        roughness: 0.18,
        metalness: 0.05,
      });
    }
    const group = new THREE.Group();
    group.name = 'PedSmartphoneProp';
    const body = new THREE.Mesh(
      PedestrianAgent.sharedPhoneBodyGeo,
      PedestrianAgent.sharedPhoneBodyMat!,
    );
    body.castShadow = false;
    body.receiveShadow = false;
    const screen = new THREE.Mesh(
      PedestrianAgent.sharedPhoneScreenGeo!,
      PedestrianAgent.sharedPhoneScreenMat!,
    );
    screen.position.z = 0.008;
    screen.castShadow = false;
    screen.receiveShadow = false;
    group.add(body, screen);

    const scale = isQuaternius ? 1.85 : 1.0;
    group.scale.setScalar(scale);
    group.position.set(0, isQuaternius ? 0.14 : 0.06, isQuaternius ? 0.12 : 0.04);
    group.rotation.set(-0.6, 0, 0);
    group.visible = false;
    return group;
  }

  constructor(
    config: PedestrianConfig,
    clonedModel: THREE.Object3D,
    animations: readonly THREE.AnimationClip[],
    collisionWorld: CollisionWorld,
    baseScaleFactor: number,
    baseMinYOffset: number,
    referenceHeightMeters: number,
    variation: PedestrianVariation,
  ) {
    this.config = config;
    this.variation = variation;
    this.collisionWorld = collisionWorld;
    this.model = clonedModel;
    this.heightMeters = variation.heightMeters;
    this.cruiseSpeedMs = config.walkSpeedMs * variation.speedFactor;
    this.cadenceFactor = variation.cadenceFactor;
    this.pacePhaseOffset = Math.random() * Math.PI * 2;
    this.rainBehavior = assignPedestrianRainBehavior(config.id);
    this.raincoatTintColor.setHex(this.rainBehavior.gearColorHex);
    this.pedRadius =
      BASE_PED_RADIUS *
      Math.max(0.84, variation.widthScale) *
      (variation.ageGroup === 'child' ? 0.86 : 1.0);

    // 年齢層・身長（子供 125〜135cm / 大人 158〜182cm）＋体型幅（細身・標準・がっしり）を反映しつつ足裏 Y=0 接地を維持
    const heightRatio = variation.heightMeters / referenceHeightMeters;
    const finalHeightScale = baseScaleFactor * heightRatio;
    clonedModel.scale.set(
      finalHeightScale * variation.widthScale,
      finalHeightScale,
      finalHeightScale * variation.depthScale,
    );
    clonedModel.position.set(0, baseMinYOffset * heightRatio, 0);

    // M1 iPad Air 最適化: AI 歩行者は castShadow = false、ジオメトリ・テクスチャは共有し
    // 各個体のマテリアルのみ複製して服装・肌・髪色の豊富なカラーパレットを適用
    const skinColor = new THREE.Color(variation.skinHex);
    const hairColor = new THREE.Color(variation.hairHex);
    const topColor = new THREE.Color(variation.wardrobe.topHex);
    const bottomColor = new THREE.Color(variation.wardrobe.bottomHex);
    const accentColor = new THREE.Color(variation.wardrobe.accentHex);

    clonedModel.traverse((node) => {
      if (node instanceof THREE.SkinnedMesh) {
        node.frustumCulled = false;
      }
      if (node instanceof THREE.Mesh) {
        node.castShadow = false;
        node.receiveShadow = true;

        const applyMat = (mat: THREE.Material): THREE.Material => {
          const result =
            variation.modelSpec.rigKind === 'quaternius'
              ? this.cloneQuaterniusMaterial(
                  mat,
                  skinColor,
                  hairColor,
                  topColor,
                  bottomColor,
                  accentColor,
                )
              : this.cloneMixamoFallbackMaterial(
                  mat,
                  skinColor,
                  topColor,
                  bottomColor,
                  hairColor,
                  variation,
                );
          if (result instanceof THREE.MeshStandardMaterial) {
            const lname = result.name.toLowerCase();
            if (lname !== 'face' && !lname.includes('eye') && !result.transparent) {
              const category: 'hair' | 'top' | 'bottom' | 'skin' | 'other' =
                lname.includes('hair') || lname.includes('brow')
                  ? 'hair'
                  : lname.includes('skin')
                    ? 'skin'
                    : lname.includes('shirt') || lname === 'black' || lname.includes('vest')
                      ? 'top'
                      : lname.includes('pants') || lname.includes('legs')
                        ? 'bottom'
                        : 'other';
              this.trackedRainMaterials.push({
                mat: result,
                category,
                baseColor: result.color.clone(),
                baseRoughness: result.roughness,
                baseEnvMapIntensity: result.envMapIntensity,
              });
            }
          }
          return result;
        };

        if (Array.isArray(node.material)) {
          node.material = node.material.map(applyMat);
        } else if (node.material) {
          node.material = applyMat(node.material);
        }
      }
    });

    // 頭部・胴体ボーンへ軽量 3D 装着パーツ（帽子・ニット帽・メガネ・リュック・ショルダーバッグ）をアタッチ
    const attached = attachPedestrianAccessories(
      clonedModel,
      variation.modelSpec.rigKind,
      variation.accessories,
      variation.ageGroup === 'child',
    );
    for (let i = 0; i < attached.materials.length; i += 1) {
      this.clonedMaterials.push(attached.materials[i]);
    }

    // PHASE 5-F2 / 5-F3a: 左右確認・スマホ・雨具ポーズ用ボーンキャッシュ＆軽量スマホプロップ装着
    const isQuat = variation.modelSpec.rigKind === 'quaternius';
    let headB: THREE.Object3D | null = null;
    let torsoB: THREE.Object3D | null = null;
    let rUpperB: THREE.Object3D | null = null;
    let rLowerB: THREE.Object3D | null = null;
    let rHandB: THREE.Object3D | null = null;
    let headwearGrp: THREE.Object3D | null = null;
    clonedModel.traverse((obj) => {
      const n = obj.name;
      if (!headB && (n === 'Head' || n === 'mixamorig:Head')) headB = obj;
      if (
        !torsoB &&
        (n === 'Torso' || n === 'Chest' || n === 'mixamorig:Spine2' || n === 'mixamorig:Spine1')
      ) {
        torsoB = obj;
      }
      if (!rUpperB && (n === 'UpperArm.R' || n === 'mixamorig:RightArm')) rUpperB = obj;
      if (!rLowerB && (n === 'LowerArm.R' || n === 'mixamorig:RightForeArm')) rLowerB = obj;
      if (!rHandB && (n === 'Fist.R' || n === 'mixamorig:RightHand')) rHandB = obj;
      if (!headwearGrp && (n === 'PedAccessory_cap' || n === 'PedAccessory_beanie')) {
        headwearGrp = obj;
      }
    });
    this.headBone = headB;
    this.torsoBone = torsoB;
    this.rightUpperArmBone = rUpperB;
    this.rightLowerArmBone = rLowerB;
    this.rightHandBone = rHandB;
    this.headwearAccessoryGroup = headwearGrp;
    if (rHandB) {
      const phone = PedestrianAgent.createLightweightPhoneProp(isQuat);
      (rHandB as THREE.Object3D).add(phone);
      this.phonePropGroup = phone;
    } else {
      this.phonePropGroup = null;
    }

    this.root = new THREE.Group();
    this.root.name = `${config.id}_${variation.modelSpec.id}_${variation.buildKind}`;
    this.root.rotation.order = 'YXZ';
    this.root.add(clonedModel);

    // 個体ごとの独立 AnimationMixer & Walk / Walking / Idle アクション
    this.mixer = new THREE.AnimationMixer(clonedModel);
    const idleClip =
      animations.find((c) => c.name === 'Idle') ??
      animations.find((c) => c.name.toLowerCase().includes('idle')) ??
      animations[0] ??
      null;
    const walkClip =
      animations.find((c) => c.name === 'Walk') ??
      animations.find((c) => c.name === 'Walking') ??
      animations.find((c) => c.name.toLowerCase().includes('walk')) ??
      idleClip;

    this.idleAction = idleClip ? this.mixer.clipAction(idleClip) : null;
    this.walkAction = walkClip ? this.mixer.clipAction(walkClip) : null;

    if (this.walkAction) {
      this.walkAction.play();
      this.walkAction.time =
        (config.animPhaseOffsetSec + Math.random() * 0.45) %
        Math.max(0.1, this.walkAction.getClip().duration);
      this.isWalkingAnim = true;
    } else if (this.idleAction) {
      this.idleAction.play();
      this.isWalkingAnim = false;
    }

    // 初期ウェイポイント配置
    const wps = config.waypoints;
    this.currentWpIdx = config.startWaypointIndex % wps.length;
    this.nextWpIdx = (this.currentWpIdx + 1) % wps.length;

    const startWp = wps[this.currentWpIdx];
    const nextWp = wps[this.nextWpIdx];
    this.x = startWp.x;
    this.z = startWp.z;
    this.y = collisionWorld.getGroundHeight(this.x, this.z);
    this.yaw = Math.atan2(nextWp.x - startWp.x, nextWp.z - startWp.z);
    this.currentSpeed = this.cruiseSpeedMs;

    this.obstacleSnapshot = {
      id: config.id,
      kind: 'pedestrian',
      x: this.x,
      z: this.z,
      yaw: this.yaw,
      halfW: this.pedRadius,
      halfD: this.pedRadius,
    };

    this.syncTransform();
  }

  /**
   * CC0 Quaternius モデル（名前付き PBR マテリアル: Skin / Hair / Shirt / Pants / Black / Vest / Hat / Belt / Details / Face）
   * へ自然なカラー・質感バリエーションを直接適用する（カスタムシェーダ不要で高速）。
   */
  private cloneQuaterniusMaterial(
    mat: THREE.Material,
    skinColor: THREE.Color,
    hairColor: THREE.Color,
    topColor: THREE.Color,
    bottomColor: THREE.Color,
    accentColor: THREE.Color,
  ): THREE.Material {
    const cloned = mat.clone();
    this.clonedMaterials.push(cloned);

    if (!(cloned instanceof THREE.MeshStandardMaterial)) {
      return cloned;
    }

    const name = cloned.name.toLowerCase();
    cloned.envMapIntensity = 0.72;
    cloned.metalness = Math.min(cloned.metalness, 0.12);

    if (name === 'face' || name.includes('eye')) {
      // 目・口パーツは元の視認性を維持
      cloned.roughness = 0.65;
      return cloned;
    }

    if (name.includes('skin')) {
      cloned.color.copy(skinColor);
      cloned.roughness = 0.78;
      return cloned;
    }

    if (name.includes('hair') || name.includes('brow')) {
      cloned.color.copy(hairColor);
      cloned.roughness = 0.74;
      return cloned;
    }

    if (name.includes('shirt') || name === 'black') {
      // Suit 系モデルはジャケット・スラックスが 'Black' かつインナーが 'Shirt'
      if (
        this.variation.modelSpec.style === 'business' &&
        name.includes('shirt')
      ) {
        cloned.color.setHex(0xeef1f5);
      } else {
        cloned.color.copy(topColor);
      }
      cloned.roughness = 0.85;
      return cloned;
    }

    if (name.includes('pants') || name.includes('legs')) {
      cloned.color.copy(bottomColor);
      cloned.roughness = 0.88;
      return cloned;
    }

    if (name.includes('vest')) {
      cloned.color.copy(accentColor);
      cloned.roughness = 0.76;
      return cloned;
    }

    if (name.includes('hat')) {
      if (this.variation.modelSpec.style === 'worker') {
        cloned.color.setHex(0xe5b822); // 作業用ヘルメット（安全イエロー）
        cloned.roughness = 0.42;
      } else {
        cloned.color.copy(accentColor);
        cloned.roughness = 0.82;
      }
      return cloned;
    }

    if (name.includes('belt') || name.includes('detail')) {
      cloned.color.copy(accentColor);
      cloned.roughness = 0.72;
      return cloned;
    }

    cloned.roughness = Math.max(cloned.roughness, 0.75);
    return cloned;
  }

  /**
   * フォールバック（player.glb / Mixamo リグ）使用時のバリエーションシェーダ。
   * テクスチャ共有のまま、服装・髪色・肌色トーンを自然に変化させる。
   */
  private cloneMixamoFallbackMaterial(
    mat: THREE.Material,
    skinColor: THREE.Color,
    topColor: THREE.Color,
    bottomColor: THREE.Color,
    hairColor: THREE.Color,
    variation: PedestrianVariation,
  ): THREE.Material {
    if (!(mat instanceof THREE.MeshStandardMaterial)) {
      const cloned = mat.clone();
      this.clonedMaterials.push(cloned);
      return cloned;
    }

    const cloned = mat.clone();
    this.clonedMaterials.push(cloned);

    const lowerName = cloned.name.toLowerCase();
    if (cloned.transparent) {
      if (lowerName.includes('brow') || lowerName.includes('hair')) {
        cloned.color.copy(hairColor).lerp(new THREE.Color(0xffffff), 0.35);
      }
      return cloned;
    }

    cloned.customProgramCacheKey = () => WARDROBE_SHADER_KEY;
    cloned.onBeforeCompile = (shader) => {
      shader.uniforms.uPedTopColor = { value: topColor };
      shader.uniforms.uPedBottomColor = { value: bottomColor };
      shader.uniforms.uPedHairColor = { value: hairColor };
      shader.uniforms.uPedSkinColor = { value: skinColor };
      shader.uniforms.uPedStrengths = {
        value: new THREE.Vector3(
          variation.wardrobe.topStrength,
          variation.wardrobe.bottomStrength,
          variation.wardrobe.hairStrength,
        ),
      };

      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
varying float vPedNormY;`,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
vPedNormY = clamp(position.y / 1.7, 0.0, 1.0);`,
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
varying float vPedNormY;
uniform vec3 uPedTopColor;
uniform vec3 uPedBottomColor;
uniform vec3 uPedHairColor;
uniform vec3 uPedSkinColor;
uniform vec3 uPedStrengths;`,
        )
        .replace(
          '#include <map_fragment>',
          `#include <map_fragment>
{
  float rgDiff = smoothstep(0.02, 0.085, diffuseColor.r - diffuseColor.g);
  float gbDiff = smoothstep(0.01, 0.065, diffuseColor.g - diffuseColor.b);
  float skinBright = smoothstep(0.11, 0.26, diffuseColor.r);
  float skinMask = rgDiff * gbDiff * skinBright;
  float nonSkin = 1.0 - skinMask;

  float luma = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
  float clothShade = 0.24 + luma * 1.48;
  float hairShade = 0.20 + luma * 1.55;
  float skinShade = 0.35 + luma * 1.25;

  float bottomMask = smoothstep(0.08, 0.13, vPedNormY) * (1.0 - smoothstep(0.42, 0.46, vPedNormY));
  float topMask = smoothstep(0.42, 0.46, vPedNormY) * (1.0 - smoothstep(0.72, 0.76, vPedNormY));
  float hairMask = smoothstep(0.73, 0.78, vPedNormY);

  vec3 col = diffuseColor.rgb;
  col = mix(col, uPedSkinColor * skinShade, skinMask * 0.48);
  col = mix(col, uPedBottomColor * clothShade, bottomMask * nonSkin * uPedStrengths.y);
  col = mix(col, uPedTopColor * clothShade, topMask * nonSkin * uPedStrengths.x);
  col = mix(col, uPedHairColor * hairShade, hairMask * nonSkin * uPedStrengths.z);
  diffuseColor.rgb = col;
}`,
        );
    };
    cloned.needsUpdate = true;
    return cloned;
  }

  public getObstacleSnapshot(): TrafficObstacle {
    this.obstacleSnapshot.x = this.x;
    this.obstacleSnapshot.z = this.z;
    this.obstacleSnapshot.yaw = this.yaw;
    return this.obstacleSnapshot;
  }

  public getX(): number {
    return this.x;
  }

  public getZ(): number {
    return this.z;
  }

  public getRadius(): number {
    return this.pedRadius;
  }

  public isHitOnCooldown(): boolean {
    return this.reactionCooldown > 0;
  }

  /**
   * PHASE 5-C1: 車両やダッシュ中のプレイヤーと接触した際の非グロテスクな回避・転倒リアクションを開始する。
   * - mild: 驚いて軽く飛び退く回避ステップ (~0.95秒)
   * - severe: 衝撃で尻もち／仰向け気味に転倒し、一呼吸置いて自力で起き上がる (~2.4秒)
   */
  public triggerImpactReaction(
    pushDirX: number,
    pushDirZ: number,
    severe: boolean,
  ): boolean {
    if (this.reactionCooldown > 0) return false;

    const len = Math.hypot(pushDirX, pushDirZ);
    const nx = len > 1e-4 ? pushDirX / len : Math.sin(this.yaw);
    const nz = len > 1e-4 ? pushDirZ / len : Math.cos(this.yaw);

    this.reactionCooldown = 2.6;
    this.reactionKind = severe ? 'tumble' : 'dodge';
    this.reactionTimer = 0;
    this.reactionDuration = severe ? 2.4 : 0.95;
    this.knockVelX = nx * (severe ? 5.6 : 2.8);
    this.knockVelZ = nz * (severe ? 5.6 : 2.8);
    this.currentSpeed = 0;

    // 押し出し先から即座にわずかに逃がして車両バンパーへのめり込みを防止
    const immediateStep = severe ? 0.52 : 0.24;
    const resolved = this.collisionWorld.resolveHorizontalCollision(
      this.x + nx * immediateStep,
      this.y,
      this.z + nz * immediateStep,
      this.pedRadius,
      this.heightMeters,
    );
    this.x = resolved.x;
    this.z = resolved.z;

    // 衝突方向を向いた状態で後ろへ倒れる／飛び退く姿勢に揃える
    this.yaw = Math.atan2(-nx, -nz);
    this.lingerKind = 'none';
    this.startleTimer = 0;
    if (this.phonePropGroup) this.phonePropGroup.visible = false;

    if (
      this.isWalkingAnim &&
      this.idleAction &&
      this.walkAction &&
      this.idleAction !== this.walkAction
    ) {
      this.isWalkingAnim = false;
      this.idleAction.reset().fadeIn(0.12).play();
      this.walkAction.fadeOut(0.12);
    }

    return true;
  }

  /**
   * PHASE 5-F2: プレイヤーの急接近・クラクション・自転車ベル・近隣の事故衝撃に驚いて
   * 反射的に音源を振り向きつつ横へ避けるリアクション（警察手配は発火しない日常リアクション）。
   */
  public triggerStartle(sourceX: number, sourceZ: number): boolean {
    if (this.reactionKind !== 'none' || this.startleCooldown > 0) return false;
    const dx = this.x - sourceX;
    const dz = this.z - sourceZ;
    const len = Math.hypot(dx, dz);
    this.startleDirX = len > 1e-4 ? dx / len : Math.cos(this.yaw);
    this.startleDirZ = len > 1e-4 ? dz / len : -Math.sin(this.yaw);
    this.startleLookYaw = Math.atan2(-this.startleDirX, -this.startleDirZ);
    this.startleTimer = 1.05;
    this.startleCooldown = 2.6;
    this.lingerKind = 'none';
    this.crosswalkCheckTimer = 0;
    return true;
  }

  public update(
    dt: number,
    playerPos: THREE.Vector3 | null,
    vehicleObstacles: readonly TrafficObstacle[],
    allPedestrians: readonly PedestrianAgent[],
    trafficLights?: TrafficLightController,
    playerSpeedMs = 0,
    rainAmount = 0,
    cameraFocusPos: THREE.Vector3 | null = null,
  ): void {
    if (dt <= 0) return;

    this.lifeTimeSec += dt;

    if (this.reactionCooldown > 0) {
      this.reactionCooldown = Math.max(0, this.reactionCooldown - dt);
    }
    if (this.startleCooldown > 0) {
      this.startleCooldown = Math.max(0, this.startleCooldown - dt);
    }
    if (this.lingerCooldown > 0) {
      this.lingerCooldown = Math.max(0, this.lingerCooldown - dt);
    }

    // M1 iPad Air 最適化: 遠方（110m以遠）の歩行者は軽量距離カリング
    if (cameraFocusPos && this.reactionKind === 'none') {
      const fdx = this.x - cameraFocusPos.x;
      const fdz = this.z - cameraFocusPos.z;
      const focusDistSq = fdx * fdx + fdz * fdz;
      if (focusDistSq > 145 * 145) {
        this.root.visible = false;
        this.updateRainVisualState(dt, rainAmount, false);
        return;
      }
      this.root.visible = true;
      if (focusDistSq > 105 * 105) {
        this.updateRainVisualState(dt, rainAmount, !isPositionUnderRoof(this.x, this.z));
        return;
      }
    } else {
      this.root.visible = true;
    }

    if (this.reactionKind !== 'none') {
      this.updateRainVisualState(dt, 0, false);
      this.updateImpactReaction(dt);
      return;
    }

    // 急接近するダッシュプレイヤーへの自然な驚き回避（接触前にさっと避ける）
    if (
      playerPos &&
      playerSpeedMs > 3.5 &&
      this.startleCooldown <= 0 &&
      this.startleTimer <= 0
    ) {
      const pdx = playerPos.x - this.x;
      const pdz = playerPos.z - this.z;
      if (pdx * pdx + pdz * pdz < 2.65 * 2.65) {
        this.triggerStartle(playerPos.x, playerPos.z);
      }
    }

    const wps = this.config.waypoints;
    const targetWp = wps[this.nextWpIdx];

    const toTargetX = targetWp.x - this.x;
    const toTargetZ = targetWp.z - this.z;
    const distToTarget = Math.hypot(toTargetX, toTargetZ);

    // 1. ウェイポイント到達判定＆寄り道（スマホ確認・店舗/ベンチ周囲眺め）・横断前左右確認
    if (distToTarget <= WAYPOINT_REACH_DIST) {
      this.inCrosswalk = false;
      this.currentWpIdx = this.nextWpIdx;
      this.nextWpIdx = (this.currentWpIdx + 1) % wps.length;

      const arrivedWp = wps[this.currentWpIdx];
      if (
        arrivedWp.poiKind &&
        this.lingerCooldown <= 0 &&
        this.startleTimer <= 0 &&
        rainAmount < 0.65 &&
        Math.random() < 0.56
      ) {
        this.lingerKind =
          arrivedWp.poiKind === 'vending' || Math.random() < 0.52
            ? 'gaze'
            : 'phone';
        this.lingerTimer = 0;
        this.lingerDuration = 3.6 + Math.random() * 3.0;
        this.lingerCooldown = 14.0 + Math.random() * 10.0;
        this.lingerLookYaw =
          arrivedWp.poiLookYaw !== undefined ? arrivedWp.poiLookYaw : this.yaw;
      } else if (arrivedWp.nextCrosswalkAxis && this.startleTimer <= 0) {
        // 横断歩道手前で一瞬立ち止まって左右確認するリアルな仕草
        this.crosswalkCheckTimer = 0.72 + Math.random() * 0.42;
      }
    }

    const activeFrom = wps[this.currentWpIdx];
    const activeTo = wps[this.nextWpIdx];
    const dxGoal = activeTo.x - this.x;
    const dzGoal = activeTo.z - this.z;
    const goalDist = Math.hypot(dxGoal, dzGoal);
    const dirX = goalDist > 1e-4 ? dxGoal / goalDist : Math.sin(this.yaw);
    const dirZ = goalDist > 1e-4 ? dzGoal / goalDist : Math.cos(this.yaw);

    // 2. 信号サイクル連動（横断歩道の進入手前でのみ信号待機、進入済みなら対岸まで渡り切る）
    let waitingForSignal = false;
    const crosswalkAxis = activeFrom.nextCrosswalkAxis;
    if (crosswalkAxis && trafficLights) {
      if (!this.inCrosswalk) {
        const distFromStart = Math.hypot(
          this.x - activeFrom.x,
          this.z - activeFrom.z,
        );
        if (distFromStart < 1.1) {
          if (this.crosswalkCheckTimer > 0) {
            this.crosswalkCheckTimer = Math.max(0, this.crosswalkCheckTimer - dt);
            waitingForSignal = true;
          } else if (trafficLights.canPedestrianStartCrossing(crosswalkAxis)) {
            this.inCrosswalk = true;
          } else {
            waitingForSignal = true;
          }
        } else {
          this.inCrosswalk = true;
        }
      }
    } else {
      this.inCrosswalk = false;
      this.crosswalkCheckTimer = 0;
    }

    // 寄り道タイマー進行（スマホ確認・店舗/公園ベンチ周囲見回し）
    let isLingering = false;
    if (this.lingerKind !== 'none') {
      this.lingerTimer += dt;
      if (this.lingerTimer >= this.lingerDuration || rainAmount > 0.75) {
        this.lingerKind = 'none';
      } else {
        isLingering = true;
      }
    }

    // 3. 個体ごとの自然な速度揺らぎ＋雨天タイプ別歩調（傘・カッパは通常歩調、傘なしは1.2〜1.3倍の急ぎ足）
    const underRoofNow = rainAmount > 0.02 && isPositionUnderRoof(this.x, this.z);
    const exposedRain = underRoofNow ? 0 : Math.max(0, Math.min(1, rainAmount));
    const naturalPaceWave =
      1.0 + Math.sin(this.lifeTimeSec * 0.42 + this.pacePhaseOffset) * 0.075;
    const rainBrisk =
      1.0 + (this.rainBehavior.rainSpeedMultiplier - 1.0) * exposedRain;
    const effectiveCruise = this.cruiseSpeedMs * naturalPaceWave * rainBrisk;

    let desiredSpeed =
      waitingForSignal || isLingering
        ? 0
        : this.inCrosswalk
          ? effectiveCruise * 1.16
          : effectiveCruise;
    let steerAvoidX = 0;
    let steerAvoidZ = 0;

    // 驚き回避アクティブ時は音源・危険から横へ素早く一歩避ける
    if (this.startleTimer > 0) {
      this.startleTimer = Math.max(0, this.startleTimer - dt);
      if (this.startleTimer > 0.42) {
        desiredSpeed = this.cruiseSpeedMs * 1.55;
        steerAvoidX += this.startleDirX * 2.2;
        steerAvoidZ += this.startleDirZ * 2.2;
      } else {
        desiredSpeed = 0;
      }
    }

    // 3a. 車両（自車・AI交通車両）の前方検知と安全停止
    for (let i = 0; i < vehicleObstacles.length; i += 1) {
      const veh = vehicleObstacles[i];
      const rx = veh.x - this.x;
      const rz = veh.z - this.z;
      const maxR = Math.hypot(veh.halfW, veh.halfD) + VEHICLE_STOP_DIST + 1.0;
      const distSq = rx * rx + rz * rz;
      if (distSq > maxR * maxR) continue;

      const vCos = Math.cos(veh.yaw);
      const vSin = Math.sin(veh.yaw);
      const localX = -rx * vCos + rz * vSin;
      const localZ = -rx * vSin - rz * vCos;
      const outX = Math.max(0, Math.abs(localX) - (veh.halfW + this.pedRadius));
      const outZ = Math.max(0, Math.abs(localZ) - (veh.halfD + this.pedRadius));
      const surfaceDist = Math.hypot(outX, outZ);

      const fwdDot = rx * dirX + rz * dirZ;
      if (surfaceDist < 1.35 && fwdDot > -0.4) {
        desiredSpeed = 0;
        break;
      }
      if (surfaceDist < VEHICLE_STOP_DIST && fwdDot > 0.2) {
        const ratio = Math.max(
          0,
          (surfaceDist - 1.1) / (VEHICLE_STOP_DIST - 1.1),
        );
        desiredSpeed = Math.min(desiredSpeed, effectiveCruise * ratio);
      }
    }

    // 3b. プレイヤーへの回避・一時停止
    if (playerPos && desiredSpeed > 0 && this.startleTimer <= 0) {
      const rx = playerPos.x - this.x;
      const rz = playerPos.z - this.z;
      const dist = Math.hypot(rx, rz);
      if (dist < HUMAN_AVOID_DIST && dist > 1e-4) {
        const fwdDot = (rx * dirX + rz * dirZ) / dist;
        if (fwdDot > 0.25) {
          if (dist < HUMAN_STOP_DIST) {
            desiredSpeed = 0;
          } else {
            const weight = (HUMAN_AVOID_DIST - dist) / HUMAN_AVOID_DIST;
            steerAvoidX += -dirZ * weight * 0.85;
            steerAvoidZ += dirX * weight * 0.85;
            desiredSpeed = Math.min(desiredSpeed, effectiveCruise * 0.72);
          }
        }
      }
    }

    // 3c. 他の AI 歩行者との回避・一時停止
    if (desiredSpeed > 0 && this.startleTimer <= 0) {
      for (let i = 0; i < allPedestrians.length; i += 1) {
        const other = allPedestrians[i];
        if (other === this) continue;
        const rx = other.x - this.x;
        const rz = other.z - this.z;
        const distSq = rx * rx + rz * rz;
        if (distSq >= HUMAN_AVOID_DIST * HUMAN_AVOID_DIST || distSq < 1e-6) {
          continue;
        }
        const dist = Math.sqrt(distSq);
        const fwdDot = (rx * dirX + rz * dirZ) / dist;
        if (fwdDot > 0.2) {
          if (dist < HUMAN_STOP_DIST) {
            desiredSpeed = 0;
            break;
          }
          const weight = (HUMAN_AVOID_DIST - dist) / HUMAN_AVOID_DIST;
          const sideSign = -dirZ * rx + dirX * rz >= 0 ? -1 : 1;
          steerAvoidX += -dirZ * sideSign * weight * 0.75;
          steerAvoidZ += dirX * sideSign * weight * 0.75;
          desiredSpeed = Math.min(desiredSpeed, effectiveCruise * 0.8);
        }
      }
    }

    // 4. 速度の滑らかな補間と移動ベクトル算出
    const accel = desiredSpeed > this.currentSpeed ? 3.5 : 6.8;
    if (this.currentSpeed < desiredSpeed) {
      this.currentSpeed = Math.min(desiredSpeed, this.currentSpeed + accel * dt);
    } else {
      this.currentSpeed = Math.max(desiredSpeed, this.currentSpeed - accel * dt);
    }

    let moveX = this.startleTimer > 0.42 ? steerAvoidX : dirX + steerAvoidX;
    let moveZ = this.startleTimer > 0.42 ? steerAvoidZ : dirZ + steerAvoidZ;
    const moveLen = Math.hypot(moveX, moveZ);
    if (moveLen > 1e-4) {
      moveX /= moveLen;
      moveZ /= moveLen;
    }

    if (this.currentSpeed > 0.02) {
      const nextX = this.x + moveX * this.currentSpeed * dt;
      const nextZ = this.z + moveZ * this.currentSpeed * dt;

      const resolved = this.collisionWorld.resolveHorizontalCollision(
        nextX,
        this.y,
        nextZ,
        this.pedRadius,
        this.heightMeters,
      );
      this.x = resolved.x;
      this.z = resolved.z;

      const targetYaw = Math.atan2(moveX, moveZ);
      const yawDiff = normalizeAngle(targetYaw - this.yaw);
      this.yaw = normalizeAngle(this.yaw + yawDiff * Math.min(1, dt * 8.5));
    } else if (this.startleTimer > 0) {
      const yawDiff = normalizeAngle(this.startleLookYaw - this.yaw);
      this.yaw = normalizeAngle(this.yaw + yawDiff * Math.min(1, dt * 9.0));
    } else if (isLingering) {
      const yawDiff = normalizeAngle(this.lingerLookYaw - this.yaw);
      this.yaw = normalizeAngle(this.yaw + yawDiff * Math.min(1, dt * 4.5));
    } else if (waitingForSignal) {
      const targetYaw = Math.atan2(dirX, dirZ);
      const yawDiff = normalizeAngle(targetYaw - this.yaw);
      this.yaw = normalizeAngle(this.yaw + yawDiff * Math.min(1, dt * 6.0));
    }

    // 5. 歩行者同士およびプレイヤーとの最小距離分離（めり込み絶対防止）
    const minHumanSep = this.pedRadius * 2.15;
    if (playerPos) {
      const dx = this.x - playerPos.x;
      const dz = this.z - playerPos.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < minHumanSep * minHumanSep && dSq > 1e-6) {
        const d = Math.sqrt(dSq);
        const push = minHumanSep - d;
        this.x += (dx / d) * push;
        this.z += (dz / d) * push;
      }
    }
    for (let i = 0; i < allPedestrians.length; i += 1) {
      const other = allPedestrians[i];
      if (other === this) continue;
      const dx = this.x - other.x;
      const dz = this.z - other.z;
      const dSq = dx * dx + dz * dz;
      const sep = (this.pedRadius + other.pedRadius) * 1.08;
      if (dSq < sep * sep && dSq > 1e-6) {
        const d = Math.sqrt(dSq);
        const push = (sep - d) * 0.5;
        this.x += (dx / d) * push;
        this.z += (dz / d) * push;
      }
    }

    // 6. 歩道 (Y=0.12) <-> 車道/横断歩道 (Y=0) の滑らかな接地追従
    const groundY = this.collisionWorld.getGroundHeight(this.x, this.z);
    this.y += (groundY - this.y) * Math.min(1, dt * 14.0);
    if (Math.abs(this.y - groundY) < 0.002) {
      this.y = groundY;
    }

    // 7. Walk / Idle アニメーションクロスフェード＆個体別歩調・腕振りテンポ (cadenceFactor) 反映
    const shouldWalk = this.currentSpeed > 0.12;
    if (shouldWalk !== this.isWalkingAnim) {
      this.isWalkingAnim = shouldWalk;
      if (
        this.walkAction &&
        this.idleAction &&
        this.walkAction !== this.idleAction
      ) {
        if (shouldWalk) {
          this.walkAction.reset().fadeIn(CROSSFADE_SEC).play();
          this.idleAction.fadeOut(CROSSFADE_SEC);
        } else {
          this.idleAction.reset().fadeIn(CROSSFADE_SEC).play();
          this.walkAction.fadeOut(CROSSFADE_SEC);
        }
      }
    }

    if (this.walkAction && this.isWalkingAnim) {
      const rawRate =
        (this.currentSpeed / WALK_ANIM_REF_SPEED) * this.cadenceFactor;
      this.walkAction.timeScale = Math.max(0.58, Math.min(1.68, rawRate));
    }

    this.updateRainVisualState(dt, rainAmount, !underRoofNow);
    this.mixer.update(dt);
    this.applyNaturalBoneExpressions(dt, waitingForSignal, isLingering);
    this.syncTransform();
  }

  /**
   * PHASE 5-F3a: 雨天時の雨具展開（傘・カッパ）・急ぎ足前傾・マテリアル濡れ光沢を滑らかに更新し、
   * 晴・曇・霧や屋根下では完全に原状（キャッシュ済み元の色・roughness・envMapIntensity・帽子表示）へ復元する。
   */
  private updateRainVisualState(
    dt: number,
    rainAmount: number,
    isExposedToRain: boolean,
  ): void {
    const activeRain = isExposedToRain ? Math.max(0, Math.min(1, rainAmount)) : 0;
    const targetGear = activeRain > 0.08 ? activeRain : 0;
    const gearAlpha = 1 - Math.exp(-dt * (targetGear > this.rainGearBlend ? 4.8 : 5.5));
    this.rainGearBlend += (targetGear - this.rainGearBlend) * gearAlpha;
    if (this.rainGearBlend < 0.002 && targetGear === 0) {
      this.rainGearBlend = 0;
    }

    // 濡れ度（傘なしは素早くしっかり濡れ、傘/カッパは控えめ、晴天・屋根下で自然に乾燥）
    const wetnessCap =
      this.rainBehavior.kind === 'hurrying_wet'
        ? 1.0
        : this.rainBehavior.kind === 'raincoat'
          ? 0.35
          : 0.28;
    const targetWet = activeRain * wetnessCap;
    const wetRate = targetWet > this.rainWetness ? 0.16 : 0.24;
    if (this.rainWetness < targetWet) {
      this.rainWetness = Math.min(targetWet, this.rainWetness + dt * wetRate);
    } else if (this.rainWetness > targetWet) {
      this.rainWetness = Math.max(targetWet, this.rainWetness - dt * wetRate);
    }
    if (this.rainWetness < 0.002 && targetWet === 0) {
      this.rainWetness = 0;
    }

    // 傘なし急ぎ足歩行者のわずかな前傾姿勢
    const targetLean =
      this.rainBehavior.kind === 'hurrying_wet' &&
      this.reactionKind === 'none' &&
      this.startleTimer <= 0 &&
      this.currentSpeed > 0.25
        ? activeRain * 0.095
        : 0;
    this.rainForwardLean += (targetLean - this.rainForwardLean) * Math.min(1, dt * 6.0);

    // カッパフード展開中のみ帽子アクセサリを一時非表示（貫通防止・乾燥で完全復元）
    if (this.headwearAccessoryGroup && this.rainBehavior.kind === 'raincoat') {
      this.headwearAccessoryGroup.visible = this.rainGearBlend < 0.28;
    }

    // マテリアル濡れ光沢 & カッパ袖カラー同期（変化がないフレームはスキップして CPU 負荷ゼロ）
    const visualSignature =
      this.rainWetness +
      (this.rainBehavior.kind === 'raincoat' ? this.rainGearBlend * 2.0 : 0);
    if (Math.abs(visualSignature - this.lastAppliedRainVisual) < 0.004) {
      return;
    }
    this.lastAppliedRainVisual = visualSignature;

    const wet = this.rainWetness;
    const coatBlend =
      this.rainBehavior.kind === 'raincoat' ? this.rainGearBlend : 0;

    for (let i = 0; i < this.trackedRainMaterials.length; i += 1) {
      const entry = this.trackedRainMaterials[i];
      const mat = entry.mat;

      if (wet <= 0.001 && coatBlend <= 0.001) {
        mat.color.copy(entry.baseColor);
        mat.roughness = entry.baseRoughness;
        mat.envMapIntensity = entry.baseEnvMapIntensity;
        continue;
      }

      if (coatBlend > 0.01 && entry.category === 'top') {
        // カッパ着用時は袖部分もカッパ同色の防水ツヤ質感へ自然になじませる
        this.wetColorScratch.copy(entry.baseColor).lerp(this.raincoatTintColor, coatBlend * 0.88);
        mat.color.copy(this.wetColorScratch);
        mat.roughness =
          entry.baseRoughness + (0.24 - entry.baseRoughness) * coatBlend;
        mat.envMapIntensity =
          entry.baseEnvMapIntensity + (1.4 - entry.baseEnvMapIntensity) * coatBlend;
        continue;
      }

      // 傘なし急ぎ足は全身しっかり濡れ光沢、傘・カッパ保持者は足元・裾中心に控えめな湿り
      const partMul =
        this.rainBehavior.kind === 'hurrying_wet'
          ? entry.category === 'hair'
            ? 1.0
            : entry.category === 'skin'
              ? 0.55
              : 0.92
          : entry.category === 'bottom'
            ? 0.85
            : 0.25;
      const w = Math.min(1, wet * partMul);
      const darken =
        entry.category === 'skin'
          ? 1.0 - w * 0.04
          : entry.category === 'hair'
            ? 1.0 - w * 0.24
            : 1.0 - w * 0.2;
      const targetRough =
        entry.category === 'hair'
          ? 0.22
          : entry.category === 'skin'
            ? 0.36
            : 0.38;
      const targetEnv =
        entry.category === 'hair' ? 1.38 : entry.category === 'skin' ? 1.05 : 1.24;

      mat.color.copy(entry.baseColor).multiplyScalar(darken);
      mat.roughness =
        entry.baseRoughness + (targetRough - entry.baseRoughness) * w;
      mat.envMapIntensity =
        entry.baseEnvMapIntensity + (targetEnv - entry.baseEnvMapIntensity) * w;
    }
  }

  /**
   * PHASE 5-F2 / 5-F3a: ミキサー更新後に頭部・右腕ボーンへ自然な日常動作および雨天保持ポーズを
   * ゼロアロケーションで重畳する。
   * - 信号待ち・横断前: 左右をしっかり見回す
   * - スマホ確認: 顔を少し伏せ、右腕を上げて軽量スマホを眺める（雨天傘保持時は抑制）
   * - 店舗・公園見回し: 周囲をゆったり眺める
   * - 驚き回避: 音源方向へ素早く首を振り、軽く身を引く
   * - 雨天・傘保持: 右腕を自然な位置に上げて傘の柄を握る
   * - 雨天・傘なし急ぎ足: 少し俯きつつ右腕を額付近へかざして雨をしのぐ仕草
   */
  private applyNaturalBoneExpressions(
    dt: number,
    waitingForSignal: boolean,
    isLingering: boolean,
  ): void {
    const holdingUmbrella =
      this.rainBehavior.kind === 'umbrella' && this.rainGearBlend > 0.02;
    const hurryingInRain =
      this.rainBehavior.kind === 'hurrying_wet' && this.rainGearBlend > 0.02;

    let targetHeadYaw = 0;
    let targetHeadPitch = 0;
    let targetPhoneBlend = 0;

    if (this.startleTimer > 0) {
      targetHeadYaw = Math.max(
        -0.75,
        Math.min(0.75, normalizeAngle(this.startleLookYaw - this.yaw) * 0.8),
      );
      targetHeadPitch = -0.14;
      targetPhoneBlend = 0;
    } else if (waitingForSignal || this.crosswalkCheckTimer > 0) {
      // 横断歩道・信号前で左右を安全確認（右→左→正面の自然なリズム）
      targetHeadYaw = Math.sin(this.lifeTimeSec * 2.15 + this.pacePhaseOffset) * 0.56;
      targetHeadPitch = 0.04;
    } else if (isLingering && this.lingerKind === 'phone' && !holdingUmbrella && !hurryingInRain) {
      targetHeadYaw = Math.sin(this.lingerTimer * 0.9) * 0.08;
      targetHeadPitch = 0.38;
      targetPhoneBlend = 1.0;
    } else if (isLingering && this.lingerKind === 'gaze') {
      targetHeadYaw = Math.sin(this.lingerTimer * 1.15) * 0.44;
      targetHeadPitch = -0.06 + Math.cos(this.lingerTimer * 0.8) * 0.06;
    } else if (hurryingInRain) {
      // 傘なし急ぎ足：雨粒を避けてわずかに俯き気味
      targetHeadYaw = Math.sin(this.lifeTimeSec * 0.9 + this.pacePhaseOffset) * 0.09;
      targetHeadPitch = 0.16 * this.rainGearBlend;
    } else {
      // 通常歩行中もわずかに周囲へ視線を動かす
      targetHeadYaw = Math.sin(this.lifeTimeSec * 0.65 + this.pacePhaseOffset) * 0.14;
      targetHeadPitch = 0;
    }

    const headAlpha = Math.min(1, dt * 6.5);
    this.headYawCur += (targetHeadYaw - this.headYawCur) * headAlpha;
    this.headPitchCur += (targetHeadPitch - this.headPitchCur) * headAlpha;
    this.phonePoseBlend += (targetPhoneBlend - this.phonePoseBlend) * Math.min(1, dt * 5.8);

    if (
      this.headBone &&
      (Math.abs(this.headYawCur) > 0.004 || Math.abs(this.headPitchCur) > 0.004)
    ) {
      this.tempEuler.set(this.headPitchCur, this.headYawCur, 0, 'YXZ');
      this.tempQuat.setFromEuler(this.tempEuler);
      this.headBone.quaternion.multiply(this.tempQuat);
    }

    if (holdingUmbrella) {
      // 片手で傘を自然に差し上げる保持姿勢（右肩を前へ起こし肘を曲げて柄を握る）
      const b = this.rainGearBlend;
      if (this.rightUpperArmBone) {
        this.tempEuler.set(-0.92 * b, -0.14 * b, 0.18 * b, 'YXZ');
        this.tempQuat.setFromEuler(this.tempEuler);
        this.rightUpperArmBone.quaternion.multiply(this.tempQuat);
      }
      if (this.rightLowerArmBone) {
        this.tempEuler.set(-0.82 * b, 0.12 * b, 0, 'YXZ');
        this.tempQuat.setFromEuler(this.tempEuler);
        this.rightLowerArmBone.quaternion.multiply(this.tempQuat);
      }
    } else if (hurryingInRain && this.startleTimer <= 0) {
      // 傘なしで頭を軽くかばう仕草（右腕を額・こめかみ側へ持ち上げる）
      const b = this.rainGearBlend;
      if (this.rightUpperArmBone) {
        this.tempEuler.set(-1.38 * b, -0.26 * b, 0.34 * b, 'YXZ');
        this.tempQuat.setFromEuler(this.tempEuler);
        this.rightUpperArmBone.quaternion.multiply(this.tempQuat);
      }
      if (this.rightLowerArmBone) {
        this.tempEuler.set(-1.12 * b, 0.32 * b, 0, 'YXZ');
        this.tempQuat.setFromEuler(this.tempEuler);
        this.rightLowerArmBone.quaternion.multiply(this.tempQuat);
      }
    } else if (this.phonePoseBlend > 0.01) {
      const b = this.phonePoseBlend;
      if (this.rightUpperArmBone) {
        this.tempEuler.set(-0.62 * b, -0.22 * b, 0.16 * b, 'YXZ');
        this.tempQuat.setFromEuler(this.tempEuler);
        this.rightUpperArmBone.quaternion.multiply(this.tempQuat);
      }
      if (this.rightLowerArmBone) {
        this.tempEuler.set(-0.88 * b, 0.18 * b, 0, 'YXZ');
        this.tempQuat.setFromEuler(this.tempEuler);
        this.rightLowerArmBone.quaternion.multiply(this.tempQuat);
      }
    }

    if (this.phonePropGroup) {
      this.phonePropGroup.visible =
        this.phonePoseBlend > 0.28 && !holdingUmbrella && !hurryingInRain;
    }
  }

  /**
   * PHASE 5-F3a: 共有 InstancedMesh 雨具レンダラーへ傘・カッパの最新ワールド姿勢を登録（ゼロアロケーション）。
   */
  public emitRainGearPose(renderer: PedestrianRainGearRenderer): void {
    if (
      !this.root.visible ||
      this.reactionKind !== 'none' ||
      this.rainGearBlend <= 0.02
    ) {
      return;
    }

    const kind = this.rainBehavior.kind;
    if (kind === 'hurrying_wet') return;

    const hRatio = this.heightMeters / 1.7;
    const smooth =
      this.rainGearBlend * this.rainGearBlend * (3 - 2 * this.rainGearBlend);
    const cosY = Math.cos(this.yaw);
    const sinY = Math.sin(this.yaw);
    // ローカル +Z (前方) = (sinY, 0, cosY), ローカル -X (右手側) = (-cosY, 0, sinY)

    if (kind === 'umbrella') {
      const anchorX =
        this.x - cosY * (0.24 * this.variation.widthScale * hRatio) + sinY * (0.27 * hRatio);
      const anchorY = this.y + this.heightMeters * 0.72;
      const anchorZ =
        this.z + sinY * (0.24 * this.variation.widthScale * hRatio) + cosY * (0.27 * hRatio);

      let hx = anchorX;
      let hy = anchorY;
      let hz = anchorZ;
      if (this.rightHandBone) {
        this.root.updateMatrixWorld(true);
        this.rightHandBone.getWorldPosition(this.worldPosScratch);
        // 手ボーンと肩前方アンカーを穏やかにブレンドし歩行腕振りの過度なブレを抑えつつ手元へ密着
        hx = anchorX * 0.58 + this.worldPosScratch.x * 0.42;
        hy = Math.max(
          this.y + this.heightMeters * 0.66,
          anchorY * 0.52 + this.worldPosScratch.y * 0.48,
        );
        hz = anchorZ * 0.58 + this.worldPosScratch.z * 0.42;
      }

      const walkBob =
        this.currentSpeed > 0.15
          ? Math.sin(this.lifeTimeSec * 7.2 + this.rainBehavior.swayPhase) * 0.018
          : 0;
      const sway = Math.sin(this.lifeTimeSec * 1.9 + this.rainBehavior.swayPhase);

      const u = this.umbrellaPoseScratch;
      u.visible = true;
      u.handX = hx;
      u.handY = hy + walkBob;
      u.handZ = hz;
      u.yaw = this.yaw;
      u.pitchTilt = 0.075 + sway * 0.025;
      u.rollTilt = -0.045 + Math.cos(this.lifeTimeSec * 1.5 + this.rainBehavior.swayPhase) * 0.022;
      u.scale = Math.max(0.76, Math.min(1.06, hRatio)) * smooth;
      u.colorHex = this.rainBehavior.gearColorHex;
      u.isTranslucent = this.rainBehavior.isTranslucent;
      renderer.pushUmbrella(u);
      return;
    }

    if (kind === 'raincoat') {
      this.root.updateMatrixWorld(true);
      let torsoX = this.x;
      let torsoY = this.y + this.heightMeters * 0.59;
      let torsoZ = this.z;
      if (this.torsoBone) {
        this.torsoBone.getWorldPosition(this.worldPosScratch);
        torsoX = this.x * 0.45 + this.worldPosScratch.x * 0.55;
        torsoY = this.worldPosScratch.y - 0.03 * hRatio;
        torsoZ = this.z * 0.45 + this.worldPosScratch.z * 0.55;
      }

      let headX = this.x;
      let headY = this.y + this.heightMeters * 0.89;
      let headZ = this.z;
      if (this.headBone) {
        this.headBone.getWorldPosition(this.worldHeadPosScratch);
        this.headBone.getWorldQuaternion(this.worldHeadQuatScratch);
        headX = this.worldHeadPosScratch.x;
        headY = this.worldHeadPosScratch.y + 0.095 * hRatio;
        headZ = this.worldHeadPosScratch.z;
      } else {
        this.tempEuler.set(0, this.yaw, 0, 'YXZ');
        this.worldHeadQuatScratch.setFromEuler(this.tempEuler);
      }

      const r = this.raincoatPoseScratch;
      r.visible = true;
      r.torsoX = torsoX;
      r.torsoY = torsoY;
      r.torsoZ = torsoZ;
      r.torsoYaw = this.yaw;
      r.torsoScaleX = hRatio * this.variation.widthScale * smooth;
      r.torsoScaleY = hRatio * smooth;
      r.torsoScaleZ = hRatio * this.variation.depthScale * smooth;
      r.headX = headX;
      r.headY = headY;
      r.headZ = headZ;
      r.headQuat.copy(this.worldHeadQuatScratch);
      r.headScale = hRatio * smooth;
      r.colorHex = this.rainBehavior.gearColorHex;
      r.isTranslucent = this.rainBehavior.isTranslucent;
      renderer.pushRaincoat(r);
    }
  }

  private updateImpactReaction(dt: number): void {
    this.reactionTimer += dt;
    const t = this.reactionTimer;
    const dur = Math.max(0.1, this.reactionDuration);

    // 減衰するノックバック移動（壁・建物コライダーを必ず尊重）
    const drag = Math.exp(-(this.reactionKind === 'tumble' ? 4.4 : 6.2) * dt);
    this.knockVelX *= drag;
    this.knockVelZ *= drag;

    if (Math.hypot(this.knockVelX, this.knockVelZ) > 0.03) {
      const resolved = this.collisionWorld.resolveHorizontalCollision(
        this.x + this.knockVelX * dt,
        this.y,
        this.z + this.knockVelZ * dt,
        this.pedRadius,
        this.heightMeters,
      );
      this.x = resolved.x;
      this.z = resolved.z;
    }

    const groundY = this.collisionWorld.getGroundHeight(this.x, this.z);
    this.y += (groundY - this.y) * Math.min(1, dt * 14.0);

    if (this.reactionKind === 'dodge') {
      const hopP = Math.min(1, t / 0.34);
      this.reactionHopY = Math.sin(hopP * Math.PI) * 0.28;
      const leanP = Math.min(1, t / dur);
      this.reactionTiltX = -Math.sin(leanP * Math.PI) * 0.32;
    } else {
      // 非グロテスクな転倒 → 一呼吸 → 自力起立
      if (t < 0.38) {
        const p = t / 0.38;
        const easeOut = 1 - (1 - p) * (1 - p);
        this.reactionHopY = Math.sin(p * Math.PI) * 0.3 + easeOut * 0.16;
        this.reactionTiltX = -1.18 * easeOut;
      } else if (t < dur - 0.72) {
        this.reactionHopY = 0.16;
        this.reactionTiltX = -1.18;
      } else {
        const standP = Math.min(1, (t - (dur - 0.72)) / 0.72);
        const smooth = standP * standP * (3 - 2 * standP);
        this.reactionHopY = 0.16 * (1 - smooth);
        this.reactionTiltX = -1.18 * (1 - smooth);
      }
    }

    if (t >= dur) {
      this.reactionKind = 'none';
      this.reactionTimer = 0;
      this.reactionHopY = 0;
      this.reactionTiltX = 0;
      this.knockVelX = 0;
      this.knockVelZ = 0;
    }

    this.mixer.update(dt);
    this.syncTransform();
  }

  private syncTransform(): void {
    const startleHop =
      this.startleTimer > 0.72
        ? Math.sin(((1.05 - this.startleTimer) / 0.33) * Math.PI) * 0.11
        : 0;
    const pitchX =
      this.reactionKind !== 'none' ? this.reactionTiltX : this.rainForwardLean;
    this.root.position.set(this.x, this.y + this.reactionHopY + startleHop, this.z);
    this.root.rotation.set(pitchX, this.yaw, 0);
  }

  public dispose(): void {
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.model);
    if (this.phonePropGroup) {
      this.phonePropGroup.removeFromParent();
    }
    this.trackedRainMaterials.length = 0;
    for (const mat of this.clonedMaterials) {
      mat.dispose();
    }
    this.clonedMaterials.length = 0;
  }
}
