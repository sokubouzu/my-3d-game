import * as THREE from 'three';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import {
  IMPORTANT_NPC_PROFILES,
  type DialogueNpcKind,
  type ImportantNpcProfile,
} from '../data/npcDialogues';
import { getGltfLoader } from '../engine/loaders';
import {
  captureSourceRigRestSnapshot,
  type SourceRigRestSnapshot,
} from '../player/playerModel';
import type { TrafficLightController } from '../traffic/trafficLights';
import type { TrafficObstacle } from '../traffic/trafficVehicle';
import type { CollisionWorld } from '../world/collisionWorld';
import type { TimeOfDayMode } from '../world/timeOfDay';
import {
  CitizenSimAgent,
  RealPedestrianActor,
  type RetargetedNpcClipSet,
} from './pedestrianAgent';
import {
  buildBenchSitClipFromSource,
  buildPhoneCallClipFromSource,
  buildRelaxedIdleClipFromSource,
  retargetMixamoClip,
} from './pedestrianAnimation';
import {
  createPedestrianVariationPlan,
  FALLBACK_MIXAMO_MODEL_SPEC,
  PEDESTRIAN_HAIR_PALETTE,
  PEDESTRIAN_MODEL_SPECS,
  PEDESTRIAN_WARDROBE_PALETTE,
  SWAT_OFFICER_MODEL_SPEC,
  type PedestrianModelSpec,
  type PedestrianRole,
  type PedestrianVariation,
} from './pedestrianCatalog';
import { NPC_LOD_FAR_DIST_SQ } from './pedestrianLod';
import { PedestrianRainGearRenderer } from './pedestrianRainGear';
import { PEDESTRIAN_CONFIGS, type PedestrianConfig } from './pedestrianRoutes';
import {
  BenchOccupancyManager,
  PedestrianSpatialGrid,
} from './pedestrianSpatialGrid';

/**
 * PHASE 5-NPC4: 同時 3D SkinnedMesh 市民プール上限（12 -> 20体へ増員・重要NPC田中/佐藤2名と警察は別枠保護）。
 * 4段階距離LOD（<=28m 1F / 28-55m 2F / 55-85m 4F / >85m 非表示）により M1 iPad Air 60FPS を維持。
 */
export const MAX_ACTIVE_CITIZEN_POOL = 20;
const MAX_TOTAL_ACTIVE_NPCS =
  MAX_ACTIVE_CITIZEN_POOL + IMPORTANT_NPC_PROFILES.length;
const POOL_ACQUIRE_RADIUS_M = 78.0;
const POOL_ACQUIRE_RADIUS_SQ = POOL_ACQUIRE_RADIUS_M * POOL_ACQUIRE_RADIUS_M;
const POOL_RELEASE_RADIUS_SQ = NPC_LOD_FAR_DIST_SQ;
const IMPORTANT_MARKER_MAX_DIST_SQ = 42.0 * 42.0;
const SWAP_MIN_DIST_SQ = 46.0 * 46.0;
const SIM_NEAR_RADIUS_SQ = 88.0 * 88.0;

export interface PedestrianStatus {
  loadedCount: number;
  activePoolCount: number;
  totalCount: number;
  failed: boolean;
}

export interface PedestrianHitCheckResult {
  hitCount: number;
  severe: boolean;
  hitX: number;
  hitZ: number;
}

/** PHASE 5-NPC3a / 5-NPC3b: ゼロアロケーション近接会話可能NPC検索結果（重要NPC優先） */
export interface NearbyTalkableCitizenOut {
  found: boolean;
  npcId: string;
  npcKind: DialogueNpcKind;
  npcRole: PedestrianRole;
  x: number;
  y: number;
  z: number;
  distanceMeters: number;
}

export interface LoadedPedestrianTemplate {
  spec: PedestrianModelSpec;
  scene: THREE.Group;
  restSnapshot: SourceRigRestSnapshot;
  animations: THREE.AnimationClip[];
  retargetedClips: RetargetedNpcClipSet;
  baseScaleFactor: number;
  baseMinYOffset: number;
  rawMinY: number;
  rawHeight: number;
}

// ---------------------------------------------------------------------------
// ゼロアロケーション用スクラッチ
// ---------------------------------------------------------------------------
const _frustum = new THREE.Frustum();
const _projScreenMat = new THREE.Matrix4();
const _cullSphere = new THREE.Sphere();
const _aoDummy = new THREE.Object3D();
const _markerDummy = new THREE.Object3D();

/** PHASE 5-NPC3b: 重要NPC（田中・佐藤）用の見た目バリエーションを既存共有モデルから構築（追加GLB/テクスチャ0） */
function buildImportantNpcVariation(
  profile: ImportantNpcProfile,
  spec: PedestrianModelSpec,
  index: number,
): PedestrianVariation {
  const isTanaka = profile.id === 'npc_tanaka';
  const wardrobeLabel = isTanaka ? 'beige_trench' : 'navy_business';
  const wardrobe =
    PEDESTRIAN_WARDROBE_PALETTE.find((w) => w.label === wardrobeLabel) ??
    PEDESTRIAN_WARDROBE_PALETTE[0];
  const hairHex = isTanaka
    ? PEDESTRIAN_HAIR_PALETTE[2]
    : PEDESTRIAN_HAIR_PALETTE[7];

  return {
    profileIndex: 100 + index,
    profileLabel: profile.id,
    modelSpec: spec,
    role: 'resident',
    ageGroup: 'adult',
    buildKind: 'standard',
    heightMeters: profile.heightMeters,
    heightScaleFactor: profile.heightMeters / spec.targetBaseHeightMeters,
    widthScale: isTanaka ? 1.0 : 1.03,
    depthScale: isTanaka ? 1.0 : 1.02,
    skinLumaFactor: 1.0,
    skinHex: 0xffe0c8,
    hairHex,
    wardrobe,
    accessories: isTanaka
      ? {
          headwear: 'none',
          headwearHex: 0x2a2e35,
          hairAddon: 'none',
          eyewear: 'glasses',
          glasses: true,
          glassesHex: 0x2d2620,
          bag: 'briefcase',
          bagHex: 0x4b3525,
          bagAccentHex: 0xc2a878,
          defaultHandProp: 'none',
        }
      : {
          headwear: 'cap',
          headwearHex: 0x1e2e47,
          hairAddon: 'none',
          eyewear: 'sunglasses',
          glasses: true,
          glassesHex: 0x16181e,
          bag: 'none',
          bagHex: 0x242830,
          bagAccentHex: 0x94a3b8,
          defaultHandProp: 'none',
        },
    speedFactor: 1.0,
    cadenceFactor: 1.0,
    armSwingDelta: 0,
  };
}

/**
 * 64x64 放射状ソフト接地影 AO テクスチャ（全アクティブ NPC 共有 / ~16KB VRAM / 1 DC）。
 */
export function createNpcFootAoTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const half = size * 0.5;
  const grad = ctx.createRadialGradient(half, half, 2, half, half, half - 1);
  grad.addColorStop(0.0, 'rgba(8, 10, 14, 0.85)');
  grad.addColorStop(0.42, 'rgba(8, 10, 14, 0.52)');
  grad.addColorStop(0.76, 'rgba(8, 10, 14, 0.16)');
  grad.addColorStop(1.0, 'rgba(8, 10, 14, 0.0)');
  ctx.clearRect(0, 0, size, size);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return tex;
}

/**
 * PHASE 5-NPC1 / 5-NPC2: リアル3D人物 NPC（市民6素体＋警察SWAT）統括マネージャー。
 * - 軽量シミュレーション層（28住民常時更新）と 3D SkinnedMesh プール（最大12体同時描画）を完全分離。
 * - 不変バインドポーズスナップショット（`SourceRigRestSnapshot`）から自然な脱力 Idle / Walking / Running /
 *   BenchSit / PhoneCall クリップを全7素体へ安全リターゲット共有。
 * - 10mセル 2D 空間ハッシュグリッド（`PedestrianSpatialGrid`）による前方障害物回避＆全 POI 自動安全スナップ。
 * - 14脚ベンチ占有管理（`BenchOccupancyManager`）＆ 3組の2人立ち話ペア連携。
 */
export class PedestrianManager {
  private readonly scene: THREE.Scene;
  private readonly collisionWorld: CollisionWorld;
  private readonly maxAnisotropy: number;
  private readonly configs: readonly PedestrianConfig[];
  private readonly enableAmbientCitizens: boolean;
  private readonly onStatusChange?: (status: PedestrianStatus) => void;

  private readonly citizens: CitizenSimAgent[] = [];
  private readonly poolActors: RealPedestrianActor[] = [];
  private readonly importantCitizens: CitizenSimAgent[] = [];
  private readonly importantActors: RealPedestrianActor[] = [];
  private readonly loadedTemplates: LoadedPedestrianTemplate[] = [];
  private readonly templateById = new Map<string, LoadedPedestrianTemplate>();
  private swatTemplate: LoadedPedestrianTemplate | null = null;
  private phoneSourceTemplate: LoadedPedestrianTemplate | null = null;

  private sharedPlayerRestSnapshot: SourceRigRestSnapshot | null = null;
  private sharedPlayerClips: readonly THREE.AnimationClip[] | null = null;
  private officerReadyListeners: Array<(template: LoadedPedestrianTemplate) => void> = [];
  private citizenReadyListeners: Array<{
    preferredId: string;
    listener: (template: LoadedPedestrianTemplate) => void;
  }> = [];

  private readonly spatialGrid: PedestrianSpatialGrid;
  private readonly benchManager: BenchOccupancyManager;
  private readonly rainGearRenderer: PedestrianRainGearRenderer;
  private readonly footAoTex: THREE.CanvasTexture;
  private readonly footAoGeo: THREE.PlaneGeometry;
  private readonly footAoMat: THREE.MeshBasicMaterial;
  private readonly footAoInst: THREE.InstancedMesh;
  // PHASE 5-NPC3b: 重要NPC頭上インジケータ（共有 Octahedron 1 DC・テクスチャ0・castShadow=false・42m距離カリング）
  private readonly importantMarkerGeo: THREE.OctahedronGeometry;
  private readonly importantMarkerMat: THREE.MeshBasicMaterial;
  private readonly importantMarkerInst: THREE.InstancedMesh;
  private markerElapsedSec = 0;

  // ゼロアロケーション近傍ソート用バッファ
  private readonly nearCitizenIndices: number[] = [];
  private readonly nearCitizenDistSq: Float32Array;

  private frameIndex = 0;
  private activePoolCount = 0;
  private failed = false;
  private isDisposed = false;

  constructor(
    scene: THREE.Scene,
    collisionWorld: CollisionWorld,
    maxAnisotropy: number,
    onStatusChange?: (status: PedestrianStatus) => void,
    configs: readonly PedestrianConfig[] = PEDESTRIAN_CONFIGS,
    enableAmbientCitizens = true,
  ) {
    this.scene = scene;
    this.collisionWorld = collisionWorld;
    this.maxAnisotropy = maxAnisotropy;
    this.configs = configs;
    this.enableAmbientCitizens = enableAmbientCitizens;
    this.onStatusChange = onStatusChange;
    this.nearCitizenDistSq = new Float32Array(Math.max(1, configs.length));

    this.spatialGrid = new PedestrianSpatialGrid(collisionWorld);
    this.benchManager = new BenchOccupancyManager();
    this.rainGearRenderer = new PedestrianRainGearRenderer(
      scene,
      MAX_TOTAL_ACTIVE_NPCS,
      maxAnisotropy,
    );

    // 全アクティブ市民＋重要NPC共有の足元ベイク接地影（1 DC / castShadow = false）
    this.footAoTex = createNpcFootAoTexture();
    this.footAoGeo = new THREE.PlaneGeometry(0.92, 0.92);
    this.footAoGeo.rotateX(-Math.PI / 2);
    this.footAoMat = new THREE.MeshBasicMaterial({
      map: this.footAoTex,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.footAoInst = new THREE.InstancedMesh(
      this.footAoGeo,
      this.footAoMat,
      MAX_TOTAL_ACTIVE_NPCS,
    );
    this.footAoInst.name = 'NpcFootContactAoInstanced';
    this.footAoInst.castShadow = false;
    this.footAoInst.receiveShadow = false;
    this.footAoInst.frustumCulled = false;
    this.footAoInst.count = 0;
    this.footAoInst.visible = false;
    this.scene.add(this.footAoInst);

    // 重要NPC 2名専用の控えめな頭上マーカー（共有 1 DC・テクスチャ 0・castShadow = false）
    this.importantMarkerGeo = new THREE.OctahedronGeometry(0.105, 0);
    this.importantMarkerGeo.scale(0.88, 1.35, 0.88);
    this.importantMarkerMat = new THREE.MeshBasicMaterial({
      color: 0xfbbf24,
      transparent: true,
      opacity: 0.86,
      depthWrite: false,
    });
    this.importantMarkerInst = new THREE.InstancedMesh(
      this.importantMarkerGeo,
      this.importantMarkerMat,
      IMPORTANT_NPC_PROFILES.length,
    );
    this.importantMarkerInst.name = 'ImportantNpcMarkerInstanced';
    this.importantMarkerInst.castShadow = false;
    this.importantMarkerInst.receiveShadow = false;
    this.importantMarkerInst.frustumCulled = false;
    this.importantMarkerInst.count = 0;
    this.importantMarkerInst.visible = false;
    this.scene.add(this.importantMarkerInst);

    this.startLoading();
  }

  public getStatus(): PedestrianStatus {
    return {
      loadedCount: this.citizens.length + this.importantCitizens.length,
      activePoolCount: this.activePoolCount,
      totalCount: this.configs.length + IMPORTANT_NPC_PROFILES.length,
      failed: this.failed,
    };
  }

  /**
   * PHASE 5-NPC2: `player.glb` の不変バインドポーズスナップショットと共有アニメーション配列を受け取り、
   * ロード済み＆今後ロードされる全 NPC / SWAT テンプレートへ安全にリターゲット展開する（重複ダウンロード 0）。
   */
  public provideSharedPlayerAnimations(
    playerRestSnapshot: SourceRigRestSnapshot,
    playerClips: readonly THREE.AnimationClip[],
  ): void {
    if (this.isDisposed) return;
    this.sharedPlayerRestSnapshot = playerRestSnapshot;
    this.sharedPlayerClips = playerClips;
    this.retargetAllLoadedTemplates();
  }

  /**
   * PHASE 5-C2 / 5-NPC1: 警察隊員 NPC テンプレートとして `Swat.glb` を優先返却する。
   */
  public getOfficerTemplate(): LoadedPedestrianTemplate | null {
    if (this.swatTemplate) return this.swatTemplate;
    const ch01 = this.templateById.get('ch01');
    if (ch01) return ch01;
    const ch09 = this.templateById.get('ch09');
    if (ch09) return ch09;
    return this.loadedTemplates[0] ?? null;
  }

  /** SWAT テンプレート準備完了（またはリターゲット完了）時の通知購読 */
  public onOfficerTemplateReady(
    listener: (template: LoadedPedestrianTemplate) => void,
  ): void {
    this.officerReadyListeners.push(listener);
    if (this.swatTemplate) {
      listener(this.swatTemplate);
    }
  }

  /**
   * PHASE 5-KONBINI2: 既存ロード済みリアル市民 NPC テンプレートを共有参照で取得する（追加GLB/テクスチャ0）。
   */
  public getCitizenTemplate(
    preferredId: string,
  ): LoadedPedestrianTemplate | null {
    const exact = this.templateById.get(preferredId);
    if (exact) return exact;
    return this.loadedTemplates[0] ?? null;
  }

  /** PHASE 5-KONBINI2: 市民テンプレート準備完了（または Idle リターゲット完了）時の通知購読 */
  public onCitizenTemplateReady(
    preferredId: string,
    listener: (template: LoadedPedestrianTemplate) => void,
  ): void {
    this.citizenReadyListeners.push({ preferredId, listener });
    const tpl = this.getCitizenTemplate(preferredId);
    if (tpl) {
      listener(tpl);
    }
  }

  /** AI交通車両側が横断中の歩行者を検知できるよう、アクティブ住民スナップショットを追記（ゼロアロケーション） */
  public appendPedestrianObstacles(out: TrafficObstacle[]): void {
    for (let i = 0; i < this.citizens.length; i += 1) {
      const c = this.citizens[i];
      if (c.isNightDormant) continue;
      out.push(c.getObstacleSnapshot());
    }
    for (let i = 0; i < this.importantCitizens.length; i += 1) {
      out.push(this.importantCitizens[i].getObstacleSnapshot());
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

    let geomMinY = Infinity;
    let geomMaxY = -Infinity;
    const anisotropy = Math.min(4, Math.max(1, this.maxAnisotropy));

    template.traverse((node) => {
      if (node instanceof THREE.SkinnedMesh && node.skeleton) {
        node.skeleton.update();
      }
      if (node instanceof THREE.Mesh) {
        node.castShadow = false;
        node.receiveShadow = true;
        const posAttr = node.geometry?.attributes?.position;
        if (posAttr) {
          node.geometry.computeBoundingBox();
          const bb = node.geometry.boundingBox;
          if (bb) {
            if (bb.min.y < geomMinY) geomMinY = bb.min.y;
            if (bb.max.y > geomMaxY) geomMaxY = bb.max.y;
          }
        }
        const mats = Array.isArray(node.material)
          ? node.material
          : [node.material];
        for (const mat of mats) {
          if (mat instanceof THREE.MeshStandardMaterial) {
            if (mat.map) mat.map.anisotropy = anisotropy;
            if (mat.normalMap) mat.normalMap.anisotropy = anisotropy;
            if (mat.roughnessMap) mat.roughnessMap.anisotropy = anisotropy;
            mat.envMapIntensity = 0.8;
            if (spec.id === 'swat_officer') {
              mat.metalness = Math.min(mat.metalness, 0.14);
              mat.roughness = Math.max(0.62, Math.min(0.82, mat.roughness));
            } else {
              mat.metalness = Math.min(mat.metalness, 0.05);
            }
          }
        }
      }
    });

    template.updateMatrixWorld(true);
    const rawBox = new THREE.Box3().setFromObject(template);
    const rawSize = new THREE.Vector3();
    rawBox.getSize(rawSize);

    const geomHeight =
      Number.isFinite(geomMinY) && Number.isFinite(geomMaxY)
        ? geomMaxY - geomMinY
        : 0;
    const measuredHeight =
      geomHeight > 0.7 && geomHeight < 2.6
        ? geomHeight
        : rawSize.y > 0.7 && rawSize.y < 2.6
          ? rawSize.y
          : spec.referenceBodyHeight;

    const measuredMinY =
      geomHeight > 0.7 && geomHeight < 2.6
        ? geomMinY
        : Number.isFinite(rawBox.min.y) && Math.abs(rawBox.min.y) < 1.5
          ? rawBox.min.y
          : 0;

    const baseScaleFactor = spec.targetBaseHeightMeters / Math.max(0.5, measuredHeight);
    const baseMinYOffset = -measuredMinY * baseScaleFactor;

    // ロード直後の純粋バインドポーズを不変スナップショット化（Talking_On_Phone.glb のリターゲット元としても安全）
    const restSnapshot = captureSourceRigRestSnapshot(template);

    return {
      spec,
      scene: template,
      restSnapshot,
      animations: gltf.animations,
      retargetedClips: {
        idle: null,
        walk: null,
        run: null,
        phoneCall: null,
        benchSit: null,
      },
      baseScaleFactor,
      baseMinYOffset,
      rawMinY: measuredMinY,
      rawHeight: measuredHeight,
    };
  }

  private buildRetargetedClipsForTemplate(
    tpl: LoadedPedestrianTemplate,
  ): RetargetedNpcClipSet {
    let idle: THREE.AnimationClip | null = tpl.retargetedClips.idle;
    let walk: THREE.AnimationClip | null = tpl.retargetedClips.walk;
    let run: THREE.AnimationClip | null = tpl.retargetedClips.run;
    let phoneCall: THREE.AnimationClip | null = tpl.retargetedClips.phoneCall;
    let benchSit: THREE.AnimationClip | null = tpl.retargetedClips.benchSit;

    if (this.sharedPlayerRestSnapshot && this.sharedPlayerClips) {
      const srcRest = this.sharedPlayerRestSnapshot;
      const findClip = (exact: string, sub: string): THREE.AnimationClip | null =>
        this.sharedPlayerClips!.find((c) => c.name === exact) ??
        this.sharedPlayerClips!.find((c) => c.name.toLowerCase().includes(sub)) ??
        null;

      // PHASE 5-NPC2: StartWalking 第0フレーム（自然な脱力直立姿勢）から 4.0s ループ呼吸 Idle を生成
      // （player.glb の戦闘構え Idle による「変な構え」を根治）
      if (!idle) {
        const srcStartWalk = findClip('StartWalking', 'startwalk');
        if (srcStartWalk) {
          idle = buildRelaxedIdleClipFromSource(
            srcStartWalk,
            srcRest,
            tpl.scene,
            `${tpl.spec.id}_RelaxedIdle`,
          );
        }
        if (!idle) {
          const srcIdle = findClip('Idle', 'idle');
          if (srcIdle) {
            idle = retargetMixamoClip(
              srcIdle,
              srcRest,
              tpl.scene,
              `${tpl.spec.id}_Idle`,
              { lockHorizontalHips: true },
            );
          }
        }
      }

      if (!walk) {
        const srcWalk = findClip('Walking', 'walk');
        if (srcWalk) {
          walk = retargetMixamoClip(
            srcWalk,
            srcRest,
            tpl.scene,
            `${tpl.spec.id}_Walking`,
            { lockHorizontalHips: true },
          );
        }
      }

      if (!run) {
        const srcRun = findClip('Running', 'run');
        if (srcRun) {
          run = retargetMixamoClip(
            srcRun,
            srcRest,
            tpl.scene,
            `${tpl.spec.id}_Running`,
            { lockHorizontalHips: true },
          );
        }
      }

      if (!benchSit && tpl.spec.id !== 'swat_officer') {
        const srcSit = findClip('Sitting', 'sit');
        if (srcSit) {
          benchSit = buildBenchSitClipFromSource(
            srcSit,
            srcRest,
            tpl.scene,
            `${tpl.spec.id}_BenchSit`,
          );
        }
      }
    }

    // Talking_On_Phone.glb 内蔵の通話本編区間（10.5s..34.0s）を不変レストポーズ基準で安全共有
    if (
      !phoneCall &&
      tpl.spec.id !== 'swat_officer' &&
      this.phoneSourceTemplate &&
      this.phoneSourceTemplate.animations.length > 0
    ) {
      const phoneClip = this.phoneSourceTemplate.animations.find(
        (c) => c.duration > 12.0,
      );
      if (phoneClip) {
        phoneCall = buildPhoneCallClipFromSource(
          phoneClip,
          this.phoneSourceTemplate.restSnapshot,
          tpl.scene,
          `${tpl.spec.id}_PhoneCall`,
        );
      }
    }

    tpl.retargetedClips = { idle, walk, run, phoneCall, benchSit };
    return tpl.retargetedClips;
  }

  private retargetAllLoadedTemplates(): void {
    for (let i = 0; i < this.loadedTemplates.length; i += 1) {
      const tpl = this.loadedTemplates[i];
      this.buildRetargetedClipsForTemplate(tpl);
    }

    for (let i = 0; i < this.poolActors.length; i += 1) {
      const actor = this.poolActors[i];
      const tpl = this.templateById.get(actor.spec.id);
      if (tpl) {
        actor.setRetargetedClips(tpl.retargetedClips);
      }
    }

    for (let i = 0; i < this.importantActors.length; i += 1) {
      const actor = this.importantActors[i];
      const tpl = this.templateById.get(actor.spec.id);
      if (tpl) {
        actor.setRetargetedClips(tpl.retargetedClips);
      }
    }

    if (this.swatTemplate) {
      this.buildRetargetedClipsForTemplate(this.swatTemplate);
      for (let i = 0; i < this.officerReadyListeners.length; i += 1) {
        this.officerReadyListeners[i](this.swatTemplate);
      }
    }

    if (this.loadedTemplates.length > 0 && this.citizenReadyListeners.length > 0) {
      for (let i = 0; i < this.citizenReadyListeners.length; i += 1) {
        const sub = this.citizenReadyListeners[i];
        const tpl = this.getCitizenTemplate(sub.preferredId);
        if (tpl) {
          sub.listener(tpl);
        }
      }
    }
  }

  private snapAllCitizenRoutes(): void {
    for (let i = 0; i < this.citizens.length; i += 1) {
      this.citizens[i].snapWaypointsToSafeGrid(this.spatialGrid);
    }
    for (let i = 0; i < this.importantCitizens.length; i += 1) {
      this.importantCitizens[i].snapWaypointsToSafeGrid(this.spatialGrid);
    }
  }

  private startLoading(): void {
    this.emitStatus();

    const loadAll = async () => {
      const citizenPromises = PEDESTRIAN_MODEL_SPECS.map((spec) =>
        this.loadTemplate(spec),
      );
      const swatPromise = this.loadTemplate(SWAT_OFFICER_MODEL_SPEC);

      const [citizenResults, swatResult] = await Promise.all([
        Promise.allSettled(citizenPromises),
        Promise.allSettled([swatPromise]),
      ]);
      if (this.isDisposed) return;

      const availableSpecs: PedestrianModelSpec[] = [];
      for (const res of citizenResults) {
        if (res.status === 'fulfilled') {
          const tpl = res.value;
          this.loadedTemplates.push(tpl);
          this.templateById.set(tpl.spec.id, tpl);
          availableSpecs.push(tpl.spec);
          if (tpl.spec.id === 'talking_phone') {
            this.phoneSourceTemplate = tpl;
          }
        }
      }

      if (swatResult[0].status === 'fulfilled') {
        this.swatTemplate = swatResult[0].value;
      }

      if (availableSpecs.length === 0) {
        try {
          const fallbackTemplate = await this.loadTemplate(
            FALLBACK_MIXAMO_MODEL_SPEC,
          );
          if (this.isDisposed) return;
          this.loadedTemplates.push(fallbackTemplate);
          this.templateById.set(fallbackTemplate.spec.id, fallbackTemplate);
          availableSpecs.push(fallbackTemplate.spec);
        } catch {
          if (this.isDisposed) return;
          this.failed = true;
          this.emitStatus();
          return;
        }
      }

      this.retargetAllLoadedTemplates();

      const templateCount = this.loadedTemplates.length;
      this.spatialGrid.syncIfDirty();

      if (this.enableAmbientCitizens) {
        // 1. 軽量シミュレーション層：28名の目的駆動住民エージェントを全生成
        const roles = this.configs.map((c) => c.role);
        const plan = createPedestrianVariationPlan(
          this.configs.length,
          availableSpecs,
          roles,
        );
        const citizenById = new Map<string, CitizenSimAgent>();
        for (let i = 0; i < this.configs.length; i += 1) {
          const sim = new CitizenSimAgent(
            this.configs[i],
            plan[i],
            this.collisionWorld,
          );
          this.citizens.push(sim);
          citizenById.set(sim.config.id, sim);
        }

        // 2人組立ち話ペア（3組6名）を相互リンク
        for (let i = 0; i < this.citizens.length; i += 1) {
          const sim = this.citizens[i];
          const pair = sim.config.chatPair;
          if (pair) {
            const partner = citizenById.get(pair.partnerId);
            if (partner) {
              sim.bindChatPartner(partner);
            }
          }
        }

        // 全ルート・POI（自販機・店舗・ベンチ・立ち話）を空間グリッドへ安全スナップ
        this.snapAllCitizenRoutes();

        // 2. 3D 描画プール：最大 20 体（6素体×各3スロット + 軽量2スロット）のみ SkinnedMesh を事前生成して再利用
        const poolLimit = Math.min(MAX_ACTIVE_CITIZEN_POOL, this.configs.length);
        const extraLightweightIds = ['claire', 'talking_phone'];
        for (let slot = 0; slot < poolLimit; slot += 1) {
          let tpl = this.loadedTemplates[slot % templateCount];
          if (slot >= templateCount * 3) {
            const preferredId =
              extraLightweightIds[(slot - templateCount * 3) % extraLightweightIds.length];
            tpl = this.templateById.get(preferredId) ?? tpl;
          }
          const cloned = SkeletonUtils.clone(tpl.scene);
          const actor = new RealPedestrianActor(
            slot,
            tpl.spec,
            cloned,
            tpl.baseScaleFactor,
            tpl.baseMinYOffset,
            tpl.rawMinY,
            tpl.rawHeight,
          );
          actor.setRetargetedClips(tpl.retargetedClips);
          this.poolActors.push(actor);
          this.scene.add(actor.root);
        }
      }

      // 3. PHASE 5-NPC3b: 重要NPC 2名（田中・佐藤）を既存共有モデルから常駐配置（追加GLB/テクスチャ 0）
      for (let idx = 0; idx < IMPORTANT_NPC_PROFILES.length; idx += 1) {
        const profile = IMPORTANT_NPC_PROFILES[idx];
        const tpl =
          this.templateById.get(profile.preferredModelId) ??
          this.loadedTemplates[idx % templateCount];
        if (!tpl) continue;

        const impConfig: PedestrianConfig = {
          id: profile.id,
          role: 'resident',
          zone: profile.id === 'npc_tanaka' ? 'west_town' : 'central',
          nightActive: true,
          walkSpeedMs: 0,
          heightMeters: profile.heightMeters,
          tintHex: 0xffffff,
          startWaypointIndex: 0,
          animPhaseOffsetSec: idx * 0.7,
          isImportant: true,
          stationaryAnchor: {
            x: profile.homeX,
            z: profile.homeZ,
            homeYaw: profile.homeYaw,
          },
          waypoints: [{ x: profile.homeX, z: profile.homeZ, poiLookYaw: profile.homeYaw }],
        };
        const impVariation = buildImportantNpcVariation(profile, tpl.spec, idx);
        const sim = new CitizenSimAgent(impConfig, impVariation, this.collisionWorld);
        sim.snapWaypointsToSafeGrid(this.spatialGrid);

        const cloned = SkeletonUtils.clone(tpl.scene);
        const actor = new RealPedestrianActor(
          MAX_ACTIVE_CITIZEN_POOL + idx,
          tpl.spec,
          cloned,
          tpl.baseScaleFactor,
          tpl.baseMinYOffset,
          tpl.rawMinY,
          tpl.rawHeight,
        );
        actor.setRetargetedClips(tpl.retargetedClips);
        actor.bindCitizen(sim);
        this.importantCitizens.push(sim);
        this.importantActors.push(actor);
        this.scene.add(actor.root);
      }

      if (this.swatTemplate) {
        for (let i = 0; i < this.officerReadyListeners.length; i += 1) {
          this.officerReadyListeners[i](this.swatTemplate);
        }
      }

      this.emitStatus();
    };

    void loadAll();
  }

  /** クラクション・自転車ベル・事故衝突・爆発などに対し周囲の歩行者を驚かせて回避させる */
  public notifyDisturbance(x: number, z: number, radius: number): number {
    if (this.isDisposed || this.citizens.length === 0) return 0;
    const rSq = radius * radius;
    let startled = 0;
    for (let i = 0; i < this.citizens.length; i += 1) {
      const c = this.citizens[i];
      if (c.isNightDormant) continue;
      const dx = c.x - x;
      const dz = c.z - z;
      if (dx * dx + dz * dz <= rSq) {
        if (c.triggerStartle(x, z, this.benchManager)) {
          startled += 1;
        }
      }
    }
    return startled;
  }

  /**
   * PHASE 5-NPC3a / 5-NPC3b: 徒歩プレイヤー周囲（約2.8m以内）の最寄り会話可能NPCをゼロアロケーションで検索する。
   * - 重要NPC（田中・佐藤）が範囲内にいる場合は一般市民より最優先で返却する。
   * - 可視 3D プール（最大12体＋重要NPC 2体）のみを走査するため O(1) 負荷・毎フレーム GC 確保 0。
   */
  public findNearestTalkableCitizen(
    playerX: number,
    playerZ: number,
    maxRadiusMeters: number,
    out: NearbyTalkableCitizenOut,
  ): boolean {
    out.found = false;
    out.npcId = '';
    out.npcKind = 'citizen';
    out.npcRole = 'resident';
    out.x = 0;
    out.y = 0;
    out.z = 0;
    out.distanceMeters = Infinity;

    if (this.isDisposed) return false;
    const maxRadiusSq = maxRadiusMeters * maxRadiusMeters;

    // 1. 重要NPC（田中・佐藤）を最優先チェック
    let bestImpDistSq = maxRadiusSq;
    let bestImp: CitizenSimAgent | null = null;
    for (let i = 0; i < this.importantActors.length; i += 1) {
      const actor = this.importantActors[i];
      if (!actor.root.visible) continue;
      const c = actor.getBoundCitizen();
      if (!c || !c.canTalkToPlayer()) continue;
      const dx = c.x - playerX;
      const dz = c.z - playerZ;
      const distSq = dx * dx + dz * dz;
      if (distSq <= bestImpDistSq) {
        bestImpDistSq = distSq;
        bestImp = c;
      }
    }
    if (bestImp) {
      out.found = true;
      out.npcId = bestImp.config.id;
      out.npcKind = 'important';
      out.npcRole = bestImp.variation.role;
      out.x = bestImp.x;
      out.y = bestImp.y;
      out.z = bestImp.z;
      out.distanceMeters = Math.sqrt(bestImpDistSq);
      return true;
    }

    // 2. 範囲内に重要NPCがいなければ一般市民プールを検索
    if (this.poolActors.length === 0) return false;
    let bestDistSq = maxRadiusSq;
    let bestCitizen: CitizenSimAgent | null = null;

    for (let s = 0; s < this.poolActors.length; s += 1) {
      const actor = this.poolActors[s];
      if (!actor.root.visible) continue;
      const c = actor.getBoundCitizen();
      if (!c || !c.canTalkToPlayer()) continue;
      const dx = c.x - playerX;
      const dz = c.z - playerZ;
      const distSq = dx * dx + dz * dz;
      if (distSq <= bestDistSq) {
        bestDistSq = distSq;
        bestCitizen = c;
      }
    }

    if (!bestCitizen) return false;
    out.found = true;
    out.npcId = bestCitizen.config.id;
    out.npcKind = 'citizen';
    out.npcRole = bestCitizen.variation.role;
    out.x = bestCitizen.x;
    out.y = bestCitizen.y;
    out.z = bestCitizen.z;
    out.distanceMeters = Math.sqrt(bestDistSq);
    return true;
  }

  /** PHASE 5-NPC3a / 5-NPC3b: 指定NPCの歩行を一時停止し、プレイヤー方向へ旋回する会話状態へ移行する */
  public beginCitizenDialogue(
    npcId: string,
    playerX: number,
    playerZ: number,
  ): boolean {
    if (this.isDisposed) return false;
    for (let i = 0; i < this.importantCitizens.length; i += 1) {
      const c = this.importantCitizens[i];
      if (c.config.id === npcId) {
        return c.beginPlayerTalk(playerX, playerZ);
      }
    }
    for (let i = 0; i < this.citizens.length; i += 1) {
      const c = this.citizens[i];
      if (c.config.id === npcId) {
        return c.beginPlayerTalk(playerX, playerZ);
      }
    }
    return false;
  }

  /** PHASE 5-NPC3a / 5-NPC3b: 会話終了・中断時にNPCの歩行AI／常駐待機状態を100%正常復帰させる */
  public endCitizenDialogue(npcId?: string | null): void {
    for (let i = 0; i < this.importantCitizens.length; i += 1) {
      const c = this.importantCitizens[i];
      if (!npcId || c.config.id === npcId) {
        c.endPlayerTalk();
      }
    }
    for (let i = 0; i < this.citizens.length; i += 1) {
      const c = this.citizens[i];
      if (!npcId || c.config.id === npcId) {
        c.endPlayerTalk();
      }
    }
  }

  /**
   * 毎フレーム更新：
   * 1. 空間グリッド遅延同期（コライダー変更時のみ再構築＆POI自動安全スナップ）
   * 2. 全 28 名の軽量ライフ AI シミュレーション更新
   * 3. ヒステリシス付き 3D プール（56m 取得 / 64m 解放 / 最大12体）の自動割り当て
   * 4. フラスタムカリング＆中距離（25m+）2フレーム間引きスキニング更新
   * 5. 雨具 InstancedMesh（傘/カッパ）＆足元ベイク接地影 AO（1 DC）同期
   */
  public update(
    dt: number,
    playerPos: THREE.Vector3 | null,
    vehicleObstacles: readonly TrafficObstacle[],
    trafficLights?: TrafficLightController,
    playerSpeedMs = 0,
    rainAmount = 0,
    cameraFocusPos: THREE.Vector3 | null = null,
    camera?: THREE.Camera | null,
    timeOfDay: TimeOfDayMode = 'day',
    nightFactor = 0,
    playerActiveBenchId: string | null = null,
  ): void {
    if (
      this.isDisposed ||
      (this.citizens.length === 0 && this.importantCitizens.length === 0)
    ) {
      return;
    }

    this.frameIndex += 1;
    const focusX = cameraFocusPos?.x ?? playerPos?.x ?? 0;
    const focusZ = cameraFocusPos?.z ?? playerPos?.z ?? 0;

    // 0. 非同期ワールド構築でコライダーが追加・更新された場合のみ空間グリッドとPOIスナップを再同期
    if (this.spatialGrid.syncIfDirty()) {
      this.snapAllCitizenRoutes();
    }
    this.benchManager.syncPlayerState(
      playerActiveBenchId,
      playerPos?.x ?? 9999,
      playerPos?.z ?? 9999,
    );

    // 1. カメラフラスタムを1フレーム1回だけ構築（ゼロアロケーション）
    let hasFrustum = false;
    if (camera) {
      camera.updateMatrixWorld();
      _projScreenMat.multiplyMatrices(
        camera.projectionMatrix,
        camera.matrixWorldInverse,
      );
      _frustum.setFromProjectionMatrix(_projScreenMat);
      hasFrustum = true;
    }

    // 2. 軽量シミュレーション層（28住民）を一括更新しつつ近傍候補を収集
    this.nearCitizenIndices.length = 0;
    for (let i = 0; i < this.citizens.length; i += 1) {
      const c = this.citizens[i];
      const dx = c.x - focusX;
      const dz = c.z - focusZ;
      const distSq = dx * dx + dz * dz;
      this.nearCitizenDistSq[i] = distSq;

      c.update(
        dt,
        playerPos,
        vehicleObstacles,
        this.citizens,
        trafficLights,
        this.spatialGrid,
        this.benchManager,
        playerSpeedMs,
        rainAmount,
        timeOfDay,
        distSq <= SIM_NEAR_RADIUS_SQ,
      );

      if (!c.isNightDormant && distSq <= POOL_ACQUIRE_RADIUS_SQ) {
        this.nearCitizenIndices.push(i);
      }
    }

    // 3. 3D プール解放フェーズ（64m以遠または夜間休止になった個体を画面外・遠方で静かに返却）
    for (let s = 0; s < this.poolActors.length; s += 1) {
      const actor = this.poolActors[s];
      const bound = actor.getBoundCitizen();
      if (!bound) continue;
      if (bound.isTalkingToPlayer()) continue;
      const dx = bound.x - focusX;
      const dz = bound.z - focusZ;
      const distSq = dx * dx + dz * dz;
      if (bound.isNightDormant || (distSq > POOL_RELEASE_RADIUS_SQ && !bound.isReacting())) {
        actor.unbind();
      }
    }

    // 4. 近傍候補を近い順にインプレース挿入ソート（要素数 <= 28、アロケーション 0）
    const nearLen = this.nearCitizenIndices.length;
    for (let i = 1; i < nearLen; i += 1) {
      const keyIdx = this.nearCitizenIndices[i];
      const keyDist = this.nearCitizenDistSq[keyIdx];
      let j = i - 1;
      while (j >= 0 && this.nearCitizenDistSq[this.nearCitizenIndices[j]] > keyDist) {
        this.nearCitizenIndices[j + 1] = this.nearCitizenIndices[j];
        j -= 1;
      }
      this.nearCitizenIndices[j + 1] = keyIdx;
    }

    // 5. 未割当の近傍住民へ同一素体プールスロットを優先割り当て
    const nightCap =
      timeOfDay === 'night'
        ? Math.min(16, this.poolActors.length)
        : this.poolActors.length;

    let currentBoundTotal = 0;
    for (let s = 0; s < this.poolActors.length; s += 1) {
      if (this.poolActors[s].getBoundCitizen() !== null) {
        currentBoundTotal += 1;
      }
    }

    for (let k = 0; k < nearLen; k += 1) {
      const citIdx = this.nearCitizenIndices[k];
      const citizen = this.citizens[citIdx];
      if (citizen.assignedPoolSlot >= 0) continue;

      const wantedSpecId = citizen.variation.modelSpec.id;
      const citDistSq = this.nearCitizenDistSq[citIdx];

      // 5a. まず空きスロット（同一素体優先、なければ任意空き）を探索
      let chosenSlot = -1;
      if (currentBoundTotal < nightCap) {
        for (let s = 0; s < this.poolActors.length; s += 1) {
          const actor = this.poolActors[s];
          if (actor.getBoundCitizen() === null && actor.spec.id === wantedSpecId) {
            chosenSlot = s;
            break;
          }
        }
        if (chosenSlot < 0) {
          for (let s = 0; s < this.poolActors.length; s += 1) {
            if (this.poolActors[s].getBoundCitizen() === null) {
              chosenSlot = s;
              break;
            }
          }
        }
      }

      // 5b. 空きがない場合は、遠方（38m以遠かつ本個体より大幅に遠い）スロットのみ静かに入れ替え
      if (chosenSlot < 0) {
        let farthestSlot = -1;
        let farthestDistSq = Math.max(SWAP_MIN_DIST_SQ, citDistSq * 1.45);
        for (let s = 0; s < this.poolActors.length; s += 1) {
          const actor = this.poolActors[s];
          const other = actor.getBoundCitizen();
          if (!other || other.isReacting() || other.isTalkingToPlayer()) continue;
          const odx = other.x - focusX;
          const odz = other.z - focusZ;
          const oDistSq = odx * odx + odz * odz;
          const sameSpecBonus = actor.spec.id === wantedSpecId ? 1.15 : 1.0;
          if (oDistSq * sameSpecBonus > farthestDistSq) {
            farthestDistSq = oDistSq * sameSpecBonus;
            farthestSlot = s;
          }
        }
        if (farthestSlot >= 0) {
          this.poolActors[farthestSlot].unbind();
          currentBoundTotal -= 1;
          chosenSlot = farthestSlot;
        }
      }

      if (chosenSlot >= 0) {
        this.poolActors[chosenSlot].bindCitizen(citizen);
        currentBoundTotal += 1;
      }
    }

    // 6. アクティブ 3D プール個体のフラスタム判定・間引き更新・雨具＆接地影 AO 更新
    this.rainGearRenderer.beginFrame();
    this.markerElapsedSec += dt;
    let visibleCount = 0;
    let aoCount = 0;
    let markerCount = 0;

    for (let s = 0; s < this.poolActors.length; s += 1) {
      const actor = this.poolActors[s];
      const citizen = actor.getBoundCitizen();
      if (!citizen || citizen.isNightDormant) {
        actor.root.visible = false;
        continue;
      }

      const dx = citizen.x - focusX;
      const dz = citizen.z - focusZ;
      const distSq = dx * dx + dz * dz;

      let inFrustum = true;
      if (hasFrustum) {
        _cullSphere.center.set(citizen.x, citizen.y + 0.9, citizen.z);
        _cullSphere.radius = 1.35;
        inFrustum = _frustum.intersectsSphere(_cullSphere);
      }

      actor.updateFromCitizen(dt, inFrustum, distSq, this.frameIndex);

      if (actor.root.visible) {
        visibleCount += 1;
        if (inFrustum) {
          actor.emitRainGearPose(this.rainGearRenderer);
        }

        // 足元ベイク接地影 AO（ジャンプ/転倒ホップ時は自然に薄く・小さく）
        const aoScale =
          (0.88 + citizen.variation.widthScale * 0.14) *
          Math.max(0.55, 1.0 - (citizen.reactionHopY + citizen.startleHopY) * 1.1);
        _aoDummy.position.set(citizen.x, citizen.y + 0.012, citizen.z);
        _aoDummy.rotation.set(0, citizen.yaw, 0);
        _aoDummy.scale.set(aoScale, 1, aoScale);
        _aoDummy.updateMatrix();
        this.footAoInst.setMatrixAt(aoCount, _aoDummy.matrix);
        aoCount += 1;
      }
    }

    // 7. PHASE 5-NPC3b: 常駐重要NPC（田中・佐藤：最大2体）の軽量更新・距離/フラスタムカリング・頭上マーカー更新
    for (let i = 0; i < this.importantCitizens.length; i += 1) {
      const imp = this.importantCitizens[i];
      const actor = this.importantActors[i];
      const dx = imp.x - focusX;
      const dz = imp.z - focusZ;
      const distSq = dx * dx + dz * dz;

      imp.update(
        dt,
        playerPos,
        vehicleObstacles,
        this.citizens,
        trafficLights,
        this.spatialGrid,
        this.benchManager,
        playerSpeedMs,
        rainAmount,
        timeOfDay,
        distSq <= SIM_NEAR_RADIUS_SQ,
      );

      if (!actor) continue;
      if (distSq > POOL_RELEASE_RADIUS_SQ && !imp.isTalkingToPlayer()) {
        actor.root.visible = false;
        continue;
      }

      let inFrustum = true;
      if (hasFrustum) {
        _cullSphere.center.set(imp.x, imp.y + 0.95, imp.z);
        _cullSphere.radius = 1.45;
        inFrustum = _frustum.intersectsSphere(_cullSphere);
      }

      actor.updateFromCitizen(dt, inFrustum, distSq, this.frameIndex);

      if (actor.root.visible) {
        visibleCount += 1;
        if (inFrustum) {
          actor.emitRainGearPose(this.rainGearRenderer);
        }

        // 足元ベイク接地影 AO を既存 1 DC InstancedMesh へ共有統合
        if (aoCount < MAX_TOTAL_ACTIVE_NPCS) {
          const aoScale = 0.88 + imp.variation.widthScale * 0.14;
          _aoDummy.position.set(imp.x, imp.y + 0.012, imp.z);
          _aoDummy.rotation.set(0, imp.yaw, 0);
          _aoDummy.scale.set(aoScale, 1, aoScale);
          _aoDummy.updateMatrix();
          this.footAoInst.setMatrixAt(aoCount, _aoDummy.matrix);
          aoCount += 1;
        }

        // 頭上マーカー（42m 距離カリング＋フラスタム内＋非会話時のみ表示・ゼロアロケーション）
        if (
          inFrustum &&
          distSq <= IMPORTANT_MARKER_MAX_DIST_SQ &&
          !imp.isTalkingToPlayer() &&
          markerCount < IMPORTANT_NPC_PROFILES.length
        ) {
          const bob = Math.sin(this.markerElapsedSec * 2.5 + i * 1.9) * 0.045;
          _markerDummy.position.set(
            imp.x,
            imp.y + imp.heightMeters + 0.36 + bob,
            imp.z,
          );
          _markerDummy.rotation.set(0, this.markerElapsedSec * 1.35 + i, 0);
          _markerDummy.scale.set(1, 1, 1);
          _markerDummy.updateMatrix();
          this.importantMarkerInst.setMatrixAt(markerCount, _markerDummy.matrix);
          markerCount += 1;
        }
      }
    }

    this.activePoolCount = visibleCount;
    this.rainGearRenderer.endFrame();

    // AO デカール透過度（昼・夜・雨天連動で黒潰れ＆白浮き防止）
    const baseOpacity = 0.34 * (1 - nightFactor * 0.52) * (1 - rainAmount * 0.28);
    this.footAoMat.opacity = Math.max(0.12, baseOpacity);
    this.footAoInst.count = aoCount;
    this.footAoInst.visible = aoCount > 0;
    if (aoCount > 0) {
      this.footAoInst.instanceMatrix.needsUpdate = true;
    }

    this.importantMarkerInst.count = markerCount;
    this.importantMarkerInst.visible = markerCount > 0;
    if (markerCount > 0) {
      this.importantMarkerInst.instanceMatrix.needsUpdate = true;
    }
  }

  /**
   * PHASE 5-C1: 運転中の車両またはダッシュ中の徒歩プレイヤーと住民 NPC の接触・衝突判定（ゼロアロケーション）。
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

    if (this.isDisposed || this.citizens.length === 0) return false;

    const absSpeed = Math.abs(actorSpeedMs);
    if (isDriving) {
      if (absSpeed < 1.7) return false;
      const cos = Math.cos(actorYaw);
      const sin = Math.sin(actorYaw);
      const fwdX = sin;
      const fwdZ = cos;
      const leftX = cos;
      const leftZ = -sin;
      const isSevere = absSpeed >= 3.6;

      for (let i = 0; i < this.citizens.length; i += 1) {
        const c = this.citizens[i];
        if (c.isNightDormant || c.isHitOnCooldown()) continue;

        const px = c.x;
        const pz = c.z;
        const pedR = c.pedRadius;
        const dx = px - actorX;
        const dz = pz - actorZ;
        const approxR = vehicleHalfD + vehicleHalfW + pedR + 0.6;
        if (dx * dx + dz * dz > approxR * approxR) continue;

        const localX = dx * cos - dz * sin;
        const localZ = dx * sin + dz * cos;
        const expandW = vehicleHalfW + pedR + 0.16;
        const expandD = vehicleHalfD + pedR + 0.18;

        if (Math.abs(localX) <= expandW && Math.abs(localZ) <= expandD) {
          const sideSign = localX >= 0 ? 1 : -1;
          const forwardSign = actorSpeedMs >= 0 ? 1 : -1;
          const pushX = leftX * sideSign * 0.85 + fwdX * forwardSign * 0.52;
          const pushZ = leftZ * sideSign * 0.85 + fwdZ * forwardSign * 0.52;
          if (c.triggerImpactReaction(pushX, pushZ, isSevere, this.benchManager)) {
            out.hitCount += 1;
            if (isSevere) out.severe = true;
            out.hitX = px;
            out.hitZ = pz;
          }
        }
      }
    } else {
      if (absSpeed < 3.1) return false;
      const contactRad = 0.82;
      for (let i = 0; i < this.citizens.length; i += 1) {
        const c = this.citizens[i];
        if (c.isNightDormant || c.isHitOnCooldown()) continue;

        const px = c.x;
        const pz = c.z;
        const dx = px - actorX;
        const dz = pz - actorZ;
        const distSq = dx * dx + dz * dz;
        if (distSq < contactRad * contactRad && distSq > 1e-6) {
          if (c.triggerImpactReaction(dx, dz, false, this.benchManager)) {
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
    this.officerReadyListeners.length = 0;
    this.rainGearRenderer.dispose();

    this.scene.remove(this.footAoInst);
    this.footAoGeo.dispose();
    this.footAoMat.dispose();
    this.footAoTex.dispose();

    this.scene.remove(this.importantMarkerInst);
    this.importantMarkerGeo.dispose();
    this.importantMarkerMat.dispose();

    for (let i = 0; i < this.poolActors.length; i += 1) {
      const actor = this.poolActors[i];
      this.scene.remove(actor.root);
      actor.dispose();
    }
    this.poolActors.length = 0;
    this.citizens.length = 0;

    for (let i = 0; i < this.importantActors.length; i += 1) {
      const actor = this.importantActors[i];
      this.scene.remove(actor.root);
      actor.dispose();
    }
    this.importantActors.length = 0;
    this.importantCitizens.length = 0;

    const disposedGeos = new Set<THREE.BufferGeometry>();
    const disposedMats = new Set<THREE.Material>();
    const disposedTexs = new Set<THREE.Texture>();

    const disposeTemplate = (tpl: LoadedPedestrianTemplate) => {
      tpl.scene.traverse((node) => {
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
    };

    for (let i = 0; i < this.loadedTemplates.length; i += 1) {
      disposeTemplate(this.loadedTemplates[i]);
    }
    if (this.swatTemplate) {
      disposeTemplate(this.swatTemplate);
      this.swatTemplate = null;
    }
    this.loadedTemplates.length = 0;
    this.templateById.clear();
    this.phoneSourceTemplate = null;
    this.officerReadyListeners.length = 0;
    this.citizenReadyListeners.length = 0;
  }
}
