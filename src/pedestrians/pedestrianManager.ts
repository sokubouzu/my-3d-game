import * as THREE from 'three';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { getGltfLoader } from '../engine/loaders';
import { TARGET_PLAYER_HEIGHT_METERS } from '../player/playerModel';
import type { TrafficLightController } from '../traffic/trafficLights';
import type { TrafficObstacle } from '../traffic/trafficVehicle';
import type { CollisionWorld } from '../world/collisionWorld';
import { PedestrianAgent } from './pedestrianAgent';
import {
  createPedestrianVariationPlan,
  FALLBACK_MIXAMO_MODEL_SPEC,
  PEDESTRIAN_MODEL_SPECS,
  type PedestrianModelSpec,
} from './pedestrianCatalog';
import { PedestrianRainGearRenderer } from './pedestrianRainGear';
import { PEDESTRIAN_CONFIGS, type PedestrianConfig } from './pedestrianRoutes';

export interface PedestrianStatus {
  loadedCount: number;
  totalCount: number;
  failed: boolean;
}

export interface PedestrianHitCheckResult {
  hitCount: number;
  severe: boolean;
  hitX: number;
  hitZ: number;
}

export interface LoadedPedestrianTemplate {
  spec: PedestrianModelSpec;
  scene: THREE.Group;
  animations: THREE.AnimationClip[];
  baseScaleFactor: number;
  baseMinYOffset: number;
}

/**
 * 3-B / 4-B: 歩道および横断歩道を歩く AI 歩行者（8人）を統括管理するマネージャー。
 * - 優先ルート: public/assets/pedestrians/ 配下の CC0 マルチキャラクター GLB（Quaternius 8種）を並列ロード。
 * - フォールバック: 外部モデル取得失敗時は player.glb へ自動フォールバック。
 * - すべての個体へ年齢層（大人・子供）・体型・3D装着パーツ・服装/肌/髪色・歩調テンポの個体差を自動付与。
 */
export class PedestrianManager {
  private readonly scene: THREE.Scene;
  private readonly collisionWorld: CollisionWorld;
  private readonly maxAnisotropy: number;
  private readonly configs: readonly PedestrianConfig[];
  private readonly onStatusChange?: (status: PedestrianStatus) => void;

  private readonly agents: PedestrianAgent[] = [];
  private readonly loadedTemplates: LoadedPedestrianTemplate[] = [];
  private readonly rainGearRenderer: PedestrianRainGearRenderer;
  private failed = false;
  private isDisposed = false;

  constructor(
    scene: THREE.Scene,
    collisionWorld: CollisionWorld,
    maxAnisotropy: number,
    onStatusChange?: (status: PedestrianStatus) => void,
    configs: readonly PedestrianConfig[] = PEDESTRIAN_CONFIGS,
  ) {
    this.scene = scene;
    this.collisionWorld = collisionWorld;
    this.maxAnisotropy = maxAnisotropy;
    this.configs = configs;
    this.onStatusChange = onStatusChange;
    this.rainGearRenderer = new PedestrianRainGearRenderer(
      scene,
      Math.max(10, configs.length),
      maxAnisotropy,
    );

    this.startLoading();
  }

  public getStatus(): PedestrianStatus {
    return {
      loadedCount: this.agents.length,
      totalCount: this.configs.length,
      failed: this.failed,
    };
  }

  /**
   * PHASE 5-C2: 逮捕連行シネマティックの制服警官 NPC 用に、
   * ロード済みキャッシュからスーツ男性モデル（suit_male）を優先返却する（追加 GLB ロード不要）。
   */
  public getOfficerTemplate(): LoadedPedestrianTemplate | null {
    if (this.loadedTemplates.length === 0) return null;
    const suitMale = this.loadedTemplates.find((t) => t.spec.id === 'suit_male');
    if (suitMale) return suitMale;
    const casualMale = this.loadedTemplates.find(
      (t) => t.spec.id === 'casual_male',
    );
    return casualMale ?? this.loadedTemplates[0] ?? null;
  }

  /** AI交通車両側が横断中の歩行者を検知できるよう、スナップショットを out へ追記（ゼロアロケーション） */
  public appendPedestrianObstacles(out: TrafficObstacle[]): void {
    for (let i = 0; i < this.agents.length; i += 1) {
      out.push(this.agents[i].getObstacleSnapshot());
    }
  }

  private emitStatus(): void {
    if (!this.isDisposed && this.onStatusChange) {
      this.onStatusChange(this.getStatus());
    }
  }

  private async loadTemplate(
    spec: PedestrianModelSpec,
  ): Promise<LoadedPedestrianTemplate> {
    const loader = getGltfLoader();
    const gltf = await loader.loadAsync(spec.url);
    const template = gltf.scene;

    template.updateMatrixWorld(true);
    const rawBox = new THREE.Box3().setFromObject(template);
    const rawSize = new THREE.Vector3();
    rawBox.getSize(rawSize);

    // 帽子付きモデル（old_classy_female 等）で頭頂高により身長が縮まないよう、素体基準高を優先使用
    const denomHeight =
      spec.rigKind === 'quaternius' && spec.referenceBodyHeight > 0.1
        ? spec.referenceBodyHeight
        : rawSize.y > 0.01
          ? rawSize.y
          : TARGET_PLAYER_HEIGHT_METERS;

    const baseScaleFactor = TARGET_PLAYER_HEIGHT_METERS / denomHeight;
    const baseMinYOffset = Number.isFinite(rawBox.min.y)
      ? -rawBox.min.y * baseScaleFactor
      : 0;

    const anisotropy = Math.min(4, Math.max(1, this.maxAnisotropy));
    template.traverse((node) => {
      if (node instanceof THREE.Mesh) {
        const mats = Array.isArray(node.material)
          ? node.material
          : [node.material];
        for (const mat of mats) {
          if (mat instanceof THREE.MeshStandardMaterial) {
            if (mat.map) mat.map.anisotropy = anisotropy;
            if (mat.normalMap) mat.normalMap.anisotropy = anisotropy;
            if (mat.roughnessMap) mat.roughnessMap.anisotropy = anisotropy;
            mat.envMapIntensity = 0.78;
          }
        }
      }
    });

    return {
      spec,
      scene: template,
      animations: gltf.animations,
      baseScaleFactor,
      baseMinYOffset,
    };
  }

  private startLoading(): void {
    this.emitStatus();

    const loadAll = async () => {
      // 優先ルート: 8種の CC0 マルチキャラクター GLB を並列ロード
      const results = await Promise.allSettled(
        PEDESTRIAN_MODEL_SPECS.map((spec) => this.loadTemplate(spec)),
      );
      if (this.isDisposed) return;

      const templateById = new Map<string, LoadedPedestrianTemplate>();
      const availableSpecs: PedestrianModelSpec[] = [];

      for (const res of results) {
        if (res.status === 'fulfilled') {
          this.loadedTemplates.push(res.value);
          templateById.set(res.value.spec.id, res.value);
          availableSpecs.push(res.value.spec);
        }
      }

      // フォールバックルート: CC0 パックが1つも取得できなかった場合は player.glb へフォールバック
      if (availableSpecs.length === 0) {
        try {
          const fallbackTemplate = await this.loadTemplate(
            FALLBACK_MIXAMO_MODEL_SPEC,
          );
          if (this.isDisposed) return;
          this.loadedTemplates.push(fallbackTemplate);
          templateById.set(fallbackTemplate.spec.id, fallbackTemplate);
          availableSpecs.push(fallbackTemplate.spec);
        } catch {
          if (this.isDisposed) return;
          this.failed = true;
          this.emitStatus();
          return;
        }
      }

      // 各歩行者のモデル・年齢層・体型・カラー・3Dパーツ・歩調プランを一括生成
      const plan = createPedestrianVariationPlan(
        this.configs.length,
        availableSpecs,
      );

      for (let i = 0; i < this.configs.length; i += 1) {
        const cfg = this.configs[i];
        const variation = plan[i];
        const template =
          templateById.get(variation.modelSpec.id) ?? this.loadedTemplates[0];
        if (!template) continue;

        const cloned = SkeletonUtils.clone(template.scene);
        const agent = new PedestrianAgent(
          cfg,
          cloned,
          template.animations,
          this.collisionWorld,
          template.baseScaleFactor,
          template.baseMinYOffset,
          TARGET_PLAYER_HEIGHT_METERS,
          variation,
        );
        this.agents.push(agent);
        this.scene.add(agent.root);
      }

      this.emitStatus();
    };

    void loadAll();
  }

  /** PHASE 5-F2: クラクション・自転車ベル・事故衝突・爆発などに対し周囲の歩行者を驚かせて回避させる */
  public notifyDisturbance(x: number, z: number, radius: number): number {
    if (this.isDisposed || this.agents.length === 0) return 0;
    const rSq = radius * radius;
    let startled = 0;
    for (let i = 0; i < this.agents.length; i += 1) {
      const a = this.agents[i];
      const dx = a.getX() - x;
      const dz = a.getZ() - z;
      if (dx * dx + dz * dz <= rSq) {
        if (a.triggerStartle(x, z)) {
          startled += 1;
        }
      }
    }
    return startled;
  }

  public update(
    dt: number,
    playerPos: THREE.Vector3 | null,
    vehicleObstacles: readonly TrafficObstacle[],
    trafficLights?: TrafficLightController,
    playerSpeedMs = 0,
    rainAmount = 0,
    cameraFocusPos: THREE.Vector3 | null = null,
  ): void {
    if (this.isDisposed || this.agents.length === 0) return;

    this.rainGearRenderer.beginFrame();
    for (let i = 0; i < this.agents.length; i += 1) {
      const agent = this.agents[i];
      agent.update(
        dt,
        playerPos,
        vehicleObstacles,
        this.agents,
        trafficLights,
        playerSpeedMs,
        rainAmount,
        cameraFocusPos,
      );
      agent.emitRainGearPose(this.rainGearRenderer);
    }
    this.rainGearRenderer.endFrame();
  }

  /**
   * PHASE 5-C1: 運転中の車両またはダッシュ中の徒歩プレイヤーと AI 歩行者の接触・衝突を検出し、
   * 非グロテスクな転倒／回避リアクションを発火させる（ゼロアロケーション）。
   */
  public checkPlayerAndVehicleHits(
    actorX: number,
    actorZ: number,
    actorSpeedMs: number,
    actorYaw: number,
    isDriving: boolean,
    vehicleHalfW: number,
    vehicleHalfD: number,
    out: PedestrianHitCheckResult,
  ): boolean {
    out.hitCount = 0;
    out.severe = false;
    out.hitX = 0;
    out.hitZ = 0;

    if (this.isDisposed || this.agents.length === 0) return false;

    const absSpeed = Math.abs(actorSpeedMs);
    if (isDriving) {
      // 停車〜極低速 (約 6km/h 未満) では誤検出しない
      if (absSpeed < 1.7) return false;
      const cos = Math.cos(actorYaw);
      const sin = Math.sin(actorYaw);
      const fwdX = sin;
      const fwdZ = cos;
      const leftX = cos;
      const leftZ = -sin;
      const isSevere = absSpeed >= 3.6;

      for (let i = 0; i < this.agents.length; i += 1) {
        const agent = this.agents[i];
        if (agent.isHitOnCooldown()) continue;

        const px = agent.getX();
        const pz = agent.getZ();
        const pedR = agent.getRadius();
        const dx = px - actorX;
        const dz = pz - actorZ;
        const approxR = vehicleHalfD + vehicleHalfW + pedR + 0.6;
        if (dx * dx + dz * dz > approxR * approxR) continue;

        // 車両ローカル座標 (+X=左, +Z=前)
        const localX = dx * cos - dz * sin;
        const localZ = dx * sin + dz * cos;
        const expandW = vehicleHalfW + pedR + 0.16;
        const expandD = vehicleHalfD + pedR + 0.18;

        if (Math.abs(localX) <= expandW && Math.abs(localZ) <= expandD) {
          // 車体進路から横方向へ逃がしつつ前方へ少し押し出す（バンパー巻き込み防止）
          const sideSign = localX >= 0 ? 1 : -1;
          const forwardSign = actorSpeedMs >= 0 ? 1 : -1;
          const pushX = leftX * sideSign * 0.85 + fwdX * forwardSign * 0.52;
          const pushZ = leftZ * sideSign * 0.85 + fwdZ * forwardSign * 0.52;
          if (agent.triggerImpactReaction(pushX, pushZ, isSevere)) {
            out.hitCount += 1;
            if (isSevere) out.severe = true;
            out.hitX = px;
            out.hitZ = pz;
          }
        }
      }
    } else {
      // 徒歩時は全力ダッシュ体当たりのみ違反接触と判定（通常歩行のすれ違いはセーフ）
      if (absSpeed < 3.1) return false;
      const contactRad = 0.82;
      for (let i = 0; i < this.agents.length; i += 1) {
        const agent = this.agents[i];
        if (agent.isHitOnCooldown()) continue;

        const px = agent.getX();
        const pz = agent.getZ();
        const dx = px - actorX;
        const dz = pz - actorZ;
        const distSq = dx * dx + dz * dz;
        if (distSq < contactRad * contactRad && distSq > 1e-6) {
          if (agent.triggerImpactReaction(dx, dz, false)) {
            out.hitCount += 1;
            out.hitX = px;
            out.hitZ = pz;
          }
        }
      }
    }

    return out.hitCount > 0;
  }

  public dispose(): void {
    this.isDisposed = true;
    this.rainGearRenderer.dispose();

    for (let i = 0; i < this.agents.length; i += 1) {
      const agent = this.agents[i];
      this.scene.remove(agent.root);
      agent.dispose();
    }
    this.agents.length = 0;

    const disposedGeos = new Set<THREE.BufferGeometry>();
    const disposedMats = new Set<THREE.Material>();
    const disposedTexs = new Set<THREE.Texture>();

    for (let i = 0; i < this.loadedTemplates.length; i += 1) {
      const templateScene = this.loadedTemplates[i].scene;
      templateScene.traverse((node) => {
        if (!(node instanceof THREE.Mesh)) return;
        if (node.geometry && !disposedGeos.has(node.geometry)) {
          disposedGeos.add(node.geometry);
          node.geometry.dispose();
        }
        const mats = Array.isArray(node.material)
          ? node.material
          : [node.material];
        for (const mat of mats) {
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
            for (const tex of maps) {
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
    this.loadedTemplates.length = 0;
  }
}
