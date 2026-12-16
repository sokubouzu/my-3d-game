import * as THREE from 'three';
import {
  createNormalizedBoneLookup,
  type LoadedPlayerModel,
} from './playerModel';
import { createWaterDropletParticleTexture } from '../world/parkFountain';
import { isPositionUnderRoof } from '../world/rainShelter';
import type { PlayerOutfitDef } from './playerOutfitCatalog';

interface CachedMaterialState {
  mat: THREE.MeshStandardMaterial;
  kind: 'body' | 'eyes' | 'mouth' | 'brows';
  baseColor: THREE.Color;
  baseRoughness: number;
  baseEnvMapIntensity: number;
}

interface DripParticle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  life: number;
  floorY: number;
}

const PLAYER_WETNESS_SHADER_KEY = 'phase5-home12-player-body-v2';
const DRIP_PARTICLE_COUNT = 28;
const DRIP_GRAVITY = -7.8;

const DRIP_DAY_COLOR = new THREE.Color(0xe6f4ff);
const DRIP_NIGHT_COLOR = new THREE.Color(0x9fc4e8);
const DRIP_COLOR_SCRATCH = new THREE.Color();

export interface PlayerWetnessInspection {
  meshNames: string[];
  materialNames: string[];
  hasGlassesMesh: boolean;
  appliedTargets: string[];
}

/**
 * PHASE 5-F3a / HOME-12 / HOME-07B: プレイヤーの部位別濡れ表現＋クローゼット服装カラー切替コントローラー。
 *
 * player.glb 実構造検査結果:
 * - メッシュ4種: Boy01_Body_Geo (Boy01_Body_MAT1: 髪・肌/顔・パーカー/ズボン/リュック・靴を統合した単一SkinnedMesh),
 *   Boy01_Eyes_Geo (Boy01_Eyes_MAT2), Boy01_Mouth_Geo (Boy01_Mouth_MAT2), Boy01_Brows_Geo (Boy01_Brows_MAT2)。
 * - 同一 `onBeforeCompile` 内でクローゼット服装カラー（追加 VRAM 0 / 追加 DC 0）と雨天濡れ表現を競合なく統合処理する。
 */
export class PlayerWetnessController {
  private readonly scene: THREE.Scene;
  private readonly player: LoadedPlayerModel;
  private readonly cachedMaterials: CachedMaterialState[] = [];
  private readonly headBone: THREE.Object3D | null;
  private readonly leftShoulderBone: THREE.Object3D | null;
  private readonly rightShoulderBone: THREE.Object3D | null;

  private readonly wetnessUniform = { value: 0.0 };
  private readonly timeUniform = { value: 0.0 };
  // HOME-12: 服装カラー変更ユニフォーム（同一 onBeforeCompile で処理し、濡れシェーダと競合ゼロ）
  private readonly outfitEnabledUniform = { value: 0.0 };
  private readonly outfitTopColorUniform = { value: new THREE.Color(0x4b5563) };
  private readonly outfitBottomColorUniform = { value: new THREE.Color(0x2a2e35) };
  private readonly outfitShoesColorUniform = { value: new THREE.Color(0xd1d5db) };
  private readonly outfitCapColorUniform = { value: new THREE.Color(0xdc2626) };
  private readonly outfitPackColorUniform = { value: new THREE.Color(0x283d62) };

  private wetness = 0.0;
  private lastAppliedWetness = -1;
  private isUnderRoofNow = false;

  // したたる極小水滴パーティクル（28粒固定バッファ・ゼロアロケーション）
  private readonly ownsDropletTex: boolean;
  private readonly dropletTex: THREE.Texture;
  private readonly dripGeo: THREE.BufferGeometry;
  private readonly dripMat: THREE.PointsMaterial;
  private readonly dripPoints: THREE.Points;
  private readonly dripPosArray: Float32Array;
  private readonly dripPosAttr: THREE.BufferAttribute;
  private readonly drips: DripParticle[] = [];
  private dripSpawnAccumulator = 0;
  private dripSeed = 135792468;

  private readonly headWorldPos = new THREE.Vector3();
  private readonly leftShoulderWorldPos = new THREE.Vector3();
  private readonly rightShoulderWorldPos = new THREE.Vector3();
  private readonly inspection: PlayerWetnessInspection;

  constructor(
    scene: THREE.Scene,
    player: LoadedPlayerModel,
    sharedDropletTexture?: THREE.Texture,
  ) {
    this.scene = scene;
    this.player = player;

    const meshNames: string[] = [];
    const materialNames: string[] = [];
    let hasGlassesMesh = false;

    const seenMats = new Set<THREE.MeshStandardMaterial>();
    player.model.traverse((node) => {
      if (!(node instanceof THREE.Mesh)) return;
      meshNames.push(node.name || 'unnamed');
      if (/glass|lens|spectacle|eyewear/i.test(node.name)) {
        hasGlassesMesh = true;
      }
      const mats = Array.isArray(node.material) ? node.material : [node.material];
      for (const mat of mats) {
        if (!(mat instanceof THREE.MeshStandardMaterial) || seenMats.has(mat)) {
          continue;
        }
        seenMats.add(mat);
        materialNames.push(mat.name || 'unnamed');
        if (/glass|lens|spectacle|eyewear/i.test(mat.name)) {
          hasGlassesMesh = true;
        }
        const lname = mat.name.toLowerCase();
        const kind: CachedMaterialState['kind'] = lname.includes('eye')
          ? 'eyes'
          : lname.includes('mouth')
            ? 'mouth'
            : lname.includes('brow')
              ? 'brows'
              : 'body';

        this.cachedMaterials.push({
          mat,
          kind,
          baseColor: mat.color.clone(),
          baseRoughness: mat.roughness,
          baseEnvMapIntensity: mat.envMapIntensity,
        });

        if (kind === 'body') {
          this.installBodyWetnessShader(mat);
        }
      }
    });

    const bones = createNormalizedBoneLookup(player.model);
    this.headBone = bones.find('Head');
    this.leftShoulderBone = bones.find('LeftShoulder') ?? bones.find('LeftArm');
    this.rightShoulderBone = bones.find('RightShoulder') ?? bones.find('RightArm');

    this.inspection = {
      meshNames,
      materialNames,
      hasGlassesMesh,
      appliedTargets: hasGlassesMesh
        ? ['hair', 'glasses', 'face_skin', 'clothes_shoes', 'drip_particles']
        : ['hair', 'face_skin', 'clothes_shoes', 'eyes_brows', 'drip_particles'],
    };

    // 水滴パーティクルの固定バッファ構築（28粒）
    if (sharedDropletTexture) {
      this.dropletTex = sharedDropletTexture;
      this.ownsDropletTex = false;
    } else {
      this.dropletTex = createWaterDropletParticleTexture();
      this.ownsDropletTex = true;
    }

    this.dripPosArray = new Float32Array(DRIP_PARTICLE_COUNT * 3);
    for (let i = 0; i < DRIP_PARTICLE_COUNT; i += 1) {
      this.dripPosArray[i * 3 + 1] = -999;
      this.drips.push({
        active: false,
        x: 0,
        y: -999,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        age: 0,
        life: 0.5,
        floorY: 0,
      });
    }
    this.dripPosAttr = new THREE.BufferAttribute(this.dripPosArray, 3);
    this.dripPosAttr.setUsage(THREE.DynamicDrawUsage);

    this.dripGeo = new THREE.BufferGeometry();
    this.dripGeo.setAttribute('position', this.dripPosAttr);

    this.dripMat = new THREE.PointsMaterial({
      color: DRIP_DAY_COLOR.getHex(),
      map: this.dropletTex,
      size: 0.046,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
      blending: THREE.NormalBlending,
      fog: true,
    });

    this.dripPoints = new THREE.Points(this.dripGeo, this.dripMat);
    this.dripPoints.name = 'PlayerWetDripParticles';
    this.dripPoints.castShadow = false;
    this.dripPoints.receiveShadow = false;
    this.dripPoints.frustumCulled = false;
    this.dripPoints.visible = false;
    this.scene.add(this.dripPoints);
  }

  /**
   * Boy01_Body_MAT1 へバインドポーズ座標基準の軽量な服装カラー切替＋部位別濡れシェーダを統合注入する。
   * - uOutfitEnabled == 0.0 かつ uPlayerWetness == 0.0 で元の質感と数学的に完全一致する。
   */
  private installBodyWetnessShader(mat: THREE.MeshStandardMaterial): void {
    const uWet = this.wetnessUniform;
    const uTime = this.timeUniform;
    const uOutfitEnabled = this.outfitEnabledUniform;
    const uOutfitTop = this.outfitTopColorUniform;
    const uOutfitBottom = this.outfitBottomColorUniform;
    const uOutfitShoes = this.outfitShoesColorUniform;
    const uOutfitCap = this.outfitCapColorUniform;
    const uOutfitPack = this.outfitPackColorUniform;
    mat.customProgramCacheKey = () => PLAYER_WETNESS_SHADER_KEY;
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uPlayerWetness = uWet;
      shader.uniforms.uPlayerWetTime = uTime;
      shader.uniforms.uOutfitEnabled = uOutfitEnabled;
      shader.uniforms.uOutfitTop = uOutfitTop;
      shader.uniforms.uOutfitBottom = uOutfitBottom;
      shader.uniforms.uOutfitShoes = uOutfitShoes;
      shader.uniforms.uOutfitCap = uOutfitCap;
      shader.uniforms.uOutfitPack = uOutfitPack;

      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
varying vec3 vPlayerBindPos;`,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
vPlayerBindPos = position;`,
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
varying vec3 vPlayerBindPos;
uniform float uPlayerWetness;
uniform float uPlayerWetTime;
uniform float uOutfitEnabled;
uniform vec3 uOutfitTop;
uniform vec3 uOutfitBottom;
uniform vec3 uOutfitShoes;
uniform vec3 uOutfitCap;
uniform vec3 uOutfitPack;`,
        )
        .replace(
          '#include <map_fragment>',
          `#include <map_fragment>
// 肌・顔の暖色クロマ判別（頭部・首・両手）
float rgDiff = smoothstep(0.025, 0.09, diffuseColor.r - diffuseColor.g);
float gbDiff = smoothstep(0.012, 0.065, diffuseColor.g - diffuseColor.b);
float skinBright = smoothstep(0.11, 0.26, diffuseColor.r);
float headOrHand = clamp(smoothstep(1.20, 1.32, vPlayerBindPos.y) + step(0.52, abs(vPlayerBindPos.x)), 0.0, 1.0);
float pSkinMask = rgDiff * gbDiff * skinBright * headOrHand;
float nonSkin = 1.0 - pSkinMask;

if (uOutfitEnabled > 0.5) {
  float capMask = smoothstep(1.40, 1.44, vPlayerBindPos.y)
    * smoothstep(0.16, 0.30, diffuseColor.r)
    * smoothstep(0.10, 0.25, diffuseColor.r - diffuseColor.g * 1.45)
    * nonSkin;
  float hairGuard = smoothstep(1.30, 1.38, vPlayerBindPos.y) * (1.0 - capMask);
  float shoesMask = (1.0 - smoothstep(0.155, 0.175, vPlayerBindPos.y)) * nonSkin;
  float bottomMask = smoothstep(0.155, 0.175, vPlayerBindPos.y)
    * (1.0 - smoothstep(0.73, 0.77, vPlayerBindPos.y))
    * nonSkin;
  float packMask = smoothstep(0.78, 0.83, vPlayerBindPos.y)
    * (1.0 - smoothstep(1.18, 1.23, vPlayerBindPos.y))
    * (1.0 - smoothstep(-0.155, -0.125, vPlayerBindPos.z))
    * nonSkin;
  float topMask = smoothstep(0.73, 0.77, vPlayerBindPos.y)
    * (1.0 - smoothstep(1.27, 1.31, vPlayerBindPos.y))
    * (1.0 - smoothstep(0.505, 0.535, abs(vPlayerBindPos.x)))
    * (1.0 - packMask)
    * nonSkin
    * (1.0 - hairGuard);

  float cLuma = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
  float cShade = clamp(0.42 + sqrt(max(cLuma, 0.0)) * 1.65, 0.35, 1.35);

  vec3 dyed = diffuseColor.rgb;
  dyed = mix(dyed, uOutfitShoes * cShade, shoesMask * 0.84);
  dyed = mix(dyed, uOutfitBottom * cShade, bottomMask * 0.88);
  dyed = mix(dyed, uOutfitTop * cShade, topMask * 0.90);
  dyed = mix(dyed, uOutfitPack * cShade, packMask * 0.88);
  dyed = mix(dyed, uOutfitCap * cShade, capMask * 0.92);
  diffuseColor.rgb = dyed;
}

float pWetRaw = clamp(uPlayerWetness, 0.0, 1.0);
float pHairMask = 0.0;
float pShoeMask = 0.0;
if (pWetRaw > 0.001) {
  // 髪領域（頭頂部 Y>1.45 ＋ 後頭〜側頭部の非肌領域 Y>1.32, Z<0.05）
  float crownBand = smoothstep(1.43, 1.50, vPlayerBindPos.y);
  float backHairBand = smoothstep(1.31, 1.38, vPlayerBindPos.y) * (1.0 - smoothstep(0.01, 0.08, vPlayerBindPos.z));
  pHairMask = clamp(max(crownBand, backHairBand), 0.0, 1.0) * nonSkin;

  // 靴・足首の跳ね濡れ領域
  pShoeMask = (1.0 - smoothstep(0.12, 0.19, vPlayerBindPos.y)) * nonSkin;

  // 肩・上面ほどわずかに早く染み込む自然な濡れ勾配
  float topExposure = 0.84 + 0.16 * smoothstep(0.55, 1.35, vPlayerBindPos.y);
  float wCloth = pWetRaw * topExposure;

  // 部位別アルベド暗化（髪・服・靴はしっとり暗く、肌は自然な血色を維持）
  float clothDarken = mix(1.0, 0.76, wCloth);
  float hairDarken = mix(1.0, 0.70, pWetRaw);
  float skinDarken = mix(1.0, 0.95, pWetRaw);
  float shoeDarken = mix(1.0, 0.74, pWetRaw);

  float finalDarken = clothDarken;
  finalDarken = mix(finalDarken, shoeDarken, pShoeMask);
  finalDarken = mix(finalDarken, hairDarken, pHairMask);
  finalDarken = mix(finalDarken, skinDarken, pSkinMask);
  diffuseColor.rgb *= finalDarken;
}`,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
if (pWetRaw > 0.001) {
  // 微細な水膜ムラ（雨滴が伝うわずかな艶揺らぎ）
  float microBead = 0.5 + 0.5 * sin(vPlayerBindPos.x * 58.0 + vPlayerBindPos.y * 46.0 - uPlayerWetTime * 1.6)
    * cos(vPlayerBindPos.z * 54.0 - vPlayerBindPos.y * 38.0);
  float beadShift = (microBead - 0.5) * 0.06 * pWetRaw;

  float targetRough = mix(roughnessFactor, min(roughnessFactor, 0.42), pWetRaw);
  targetRough = mix(targetRough, min(roughnessFactor, 0.25), pShoeMask * pWetRaw);
  targetRough = mix(targetRough, 0.28, pSkinMask * pWetRaw);
  targetRough = mix(targetRough, 0.17, pHairMask * pWetRaw);
  roughnessFactor = clamp(targetRough + beadShift, 0.10, 1.0);
}`,
        );
    };
    mat.needsUpdate = true;
  }

  public setOutfitColors(outfit: PlayerOutfitDef): void {
    this.outfitEnabledUniform.value = outfit.recolorEnabled ? 1.0 : 0.0;
    this.outfitTopColorUniform.value.setHex(outfit.topHex);
    this.outfitBottomColorUniform.value.setHex(outfit.bottomHex);
    this.outfitShoesColorUniform.value.setHex(outfit.shoesHex);
    this.outfitCapColorUniform.value.setHex(outfit.capHex);
    this.outfitPackColorUniform.value.setHex(outfit.packHex);
  }

  public dryImmediately(): void {
    this.wetness = 0.0;
    this.dripSpawnAccumulator = 0;
    for (let i = 0; i < DRIP_PARTICLE_COUNT; i += 1) {
      this.drips[i].active = false;
      this.dripPosArray[i * 3 + 1] = -999;
    }
    this.dripPoints.visible = false;
    this.dripPosAttr.needsUpdate = true;
    this.lastAppliedWetness = -1;
    this.applyMaterialWetness(0);
  }

  public getWetness(): number {
    return this.wetness;
  }

  public isUnderRoof(): boolean {
    return this.isUnderRoofNow;
  }

  public getInspection(): PlayerWetnessInspection {
    return this.inspection;
  }

  private nextRand(): number {
    this.dripSeed = (Math.imul(this.dripSeed, 1664525) + 1013904223) >>> 0;
    return this.dripSeed / 0xffffffff;
  }

  /**
   * 毎フレーム更新：
   * - 雨天＆屋外（または屋根なし二輪乗車）で wetness 0 -> 1 上昇
   * - 晴/曇/霧、屋根下（駅キャノピー・ガソリンスタンド・バスシェルター・公園東屋）、四輪車内で徐々に乾燥 1 -> 0
   * - 髪先・肩口からの極小水滴パーティクルを更新（ゼロアロケーション）
   */
  public update(
    dt: number,
    rainAmount: number,
    playerWorldPos: THREE.Vector3,
    isShelteredInClosedVehicle: boolean,
    isPlayerModelVisible: boolean,
    nightFactor: number,
  ): void {
    if (dt <= 0) return;

    this.timeUniform.value += dt;
    this.isUnderRoofNow =
      isShelteredInClosedVehicle ||
      isPositionUnderRoof(playerWorldPos.x, playerWorldPos.z);

    const exposedRain = this.isUnderRoofNow ? 0 : Math.max(0, Math.min(1, rainAmount));

    if (exposedRain > 0.08) {
      // 約 12 秒で 0 -> 1 へしっとり濡れ上がる
      this.wetness = Math.min(1.0, this.wetness + dt * 0.085 * exposedRain);
    } else {
      // 晴/曇/霧では約 9.5 秒、雨天の屋根下/車内では約 13.5 秒で自然に乾燥
      const dryRate = rainAmount > 0.08 ? 0.075 : 0.108;
      this.wetness = Math.max(0.0, this.wetness - dt * dryRate);
    }

    this.applyMaterialWetness(this.wetness);
    this.updateDripParticles(
      dt,
      playerWorldPos,
      isPlayerModelVisible && !isShelteredInClosedVehicle,
      nightFactor,
    );
  }

  private applyMaterialWetness(w: number): void {
    if (Math.abs(w - this.lastAppliedWetness) < 0.003) return;
    this.lastAppliedWetness = w;
    this.wetnessUniform.value = w <= 0.001 ? 0.0 : w;

    for (let i = 0; i < this.cachedMaterials.length; i += 1) {
      const entry = this.cachedMaterials[i];
      const mat = entry.mat;

      if (w <= 0.001) {
        mat.color.copy(entry.baseColor);
        mat.roughness = entry.baseRoughness;
        mat.envMapIntensity = entry.baseEnvMapIntensity;
        continue;
      }

      if (entry.kind === 'body') {
        // 本体カラー・部位別 roughness はシェーダで精密制御、環境反射のみ滑らかに強調
        mat.color.copy(entry.baseColor);
        mat.roughness = entry.baseRoughness;
        mat.envMapIntensity =
          entry.baseEnvMapIntensity + (1.42 - entry.baseEnvMapIntensity) * w;
      } else if (entry.kind === 'brows') {
        mat.color.copy(entry.baseColor).multiplyScalar(1.0 - w * 0.22);
        mat.roughness = entry.baseRoughness + (0.24 - entry.baseRoughness) * w;
        mat.envMapIntensity =
          entry.baseEnvMapIntensity + (1.28 - entry.baseEnvMapIntensity) * w;
      } else if (entry.kind === 'eyes') {
        mat.roughness = entry.baseRoughness + (0.18 - entry.baseRoughness) * w;
        mat.envMapIntensity =
          entry.baseEnvMapIntensity + (1.35 - entry.baseEnvMapIntensity) * w;
      } else {
        mat.roughness = entry.baseRoughness + (0.45 - entry.baseRoughness) * w;
      }
    }
  }

  private updateDripParticles(
    dt: number,
    playerWorldPos: THREE.Vector3,
    canEmit: boolean,
    nightFactor: number,
  ): void {
    const canSpawn = canEmit && this.wetness > 0.24;

    if (canSpawn) {
      // 濡れ度に応じて毎秒 3〜11 粒ほど髪先・肩口からしずくが落ちる
      const spawnRate = 3.0 + (this.wetness - 0.24) * 10.5;
      this.dripSpawnAccumulator += dt * spawnRate;

      let spawnCount = Math.floor(this.dripSpawnAccumulator);
      if (spawnCount > 0) {
        this.dripSpawnAccumulator -= spawnCount;
        spawnCount = Math.min(spawnCount, 3);

        this.player.root.updateMatrixWorld(true);
        if (this.headBone) {
          this.headBone.getWorldPosition(this.headWorldPos);
        } else {
          this.headWorldPos.set(
            playerWorldPos.x,
            playerWorldPos.y + 1.52,
            playerWorldPos.z,
          );
        }
        if (this.leftShoulderBone) {
          this.leftShoulderBone.getWorldPosition(this.leftShoulderWorldPos);
        } else {
          this.leftShoulderWorldPos.set(
            playerWorldPos.x + 0.2,
            playerWorldPos.y + 1.32,
            playerWorldPos.z,
          );
        }
        if (this.rightShoulderBone) {
          this.rightShoulderBone.getWorldPosition(this.rightShoulderWorldPos);
        } else {
          this.rightShoulderWorldPos.set(
            playerWorldPos.x - 0.2,
            playerWorldPos.y + 1.32,
            playerWorldPos.z,
          );
        }

        for (let s = 0; s < spawnCount; s += 1) {
          this.spawnOneDrip(playerWorldPos.y);
        }
      }
    } else {
      this.dripSpawnAccumulator = 0;
    }

    let aliveCount = 0;
    const posArr = this.dripPosArray;

    for (let i = 0; i < DRIP_PARTICLE_COUNT; i += 1) {
      const p = this.drips[i];
      if (!p.active) continue;

      p.age += dt;
      if (p.age >= p.life || p.y <= p.floorY + 0.04) {
        p.active = false;
        posArr[i * 3 + 1] = -999;
        continue;
      }

      p.vy += DRIP_GRAVITY * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;

      posArr[i * 3] = p.x;
      posArr[i * 3 + 1] = p.y;
      posArr[i * 3 + 2] = p.z;
      aliveCount += 1;
    }

    if (aliveCount > 0) {
      this.dripPoints.visible = true;
      DRIP_COLOR_SCRATCH.copy(DRIP_DAY_COLOR).lerp(DRIP_NIGHT_COLOR, nightFactor);
      this.dripMat.color.copy(DRIP_COLOR_SCRATCH);
      this.dripMat.opacity = Math.min(0.72, 0.25 + this.wetness * 0.45);
      this.dripPosAttr.needsUpdate = true;
    } else if (this.dripPoints.visible) {
      this.dripPoints.visible = false;
    }
  }

  private spawnOneDrip(floorY: number): void {
    let slot: DripParticle | null = null;
    for (let i = 0; i < DRIP_PARTICLE_COUNT; i += 1) {
      if (!this.drips[i].active) {
        slot = this.drips[i];
        break;
      }
    }
    if (!slot) return;

    const r = this.nextRand();
    const angle = this.nextRand() * Math.PI * 2;
    if (r < 0.56) {
      // 濡れた髪先・額際から滴るしずく
      const rad = 0.115 + this.nextRand() * 0.045;
      slot.x = this.headWorldPos.x + Math.cos(angle) * rad;
      slot.y = this.headWorldPos.y + 0.04 + (this.nextRand() - 0.5) * 0.09;
      slot.z = this.headWorldPos.z + Math.sin(angle) * rad;
      slot.vx = Math.cos(angle) * (0.04 + this.nextRand() * 0.08);
      slot.vz = Math.sin(angle) * (0.04 + this.nextRand() * 0.08);
    } else if (r < 0.78) {
      // 左肩口から滴るしずく
      slot.x = this.leftShoulderWorldPos.x + (this.nextRand() - 0.5) * 0.14;
      slot.y = this.leftShoulderWorldPos.y - 0.02 + (this.nextRand() - 0.5) * 0.06;
      slot.z = this.leftShoulderWorldPos.z + (this.nextRand() - 0.5) * 0.14;
      slot.vx = (this.nextRand() - 0.5) * 0.12;
      slot.vz = (this.nextRand() - 0.5) * 0.12;
    } else {
      // 右肩口から滴るしずく
      slot.x = this.rightShoulderWorldPos.x + (this.nextRand() - 0.5) * 0.14;
      slot.y = this.rightShoulderWorldPos.y - 0.02 + (this.nextRand() - 0.5) * 0.06;
      slot.z = this.rightShoulderWorldPos.z + (this.nextRand() - 0.5) * 0.14;
      slot.vx = (this.nextRand() - 0.5) * 0.12;
      slot.vz = (this.nextRand() - 0.5) * 0.12;
    }

    slot.vy = -0.15 - this.nextRand() * 0.25;
    slot.age = 0;
    slot.life = 0.42 + this.nextRand() * 0.28;
    slot.floorY = floorY;
    slot.active = true;
  }

  public dispose(): void {
    // 破棄前に元の PBR 質感へ完全復元
    this.applyMaterialWetness(0);
    this.cachedMaterials.length = 0;

    this.scene.remove(this.dripPoints);
    this.dripGeo.dispose();
    this.dripMat.dispose();
    if (this.ownsDropletTex) {
      this.dropletTex.dispose();
    }
  }
}
