import * as THREE from 'three';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { getGltfLoader } from '../engine/loaders';
import type { CollisionWorld } from './collisionWorld';
import {
  ISLAND_BALL_PLACEMENTS,
  ISLAND_CHAIR_PLACEMENTS,
  ISLAND_DOCKED_SHIP_POSE,
  ISLAND_MOUNT_FUJI_SPEC,
  ISLAND_ROCK_PLACEMENTS,
  ISLAND_SHARK_ORBIT,
  ISLAND_TREASURE_CHEST_PLACEMENT,
  ISLAND_UMBRELLA_PLACEMENTS,
  ISLAND_WATER_Y,
  resolveIslandRockTransform,
  sampleIslandGroundY,
  sampleIslandOceanWaveOffset,
} from './islandAreaConfig';
import {
  createIslandSharkAiState,
  resetIslandSharkAi,
  startIslandSharkBreach,
  stepIslandSharkAi,
  type IslandSharkAiCraftTarget,
  type IslandSharkAiState,
  type IslandSharkAiStepResult,
} from '../gameplay/islandWatercraftLogic';

export type IslandVoyageDirection = 'none' | 'to_island' | 'to_takeshiba';

export interface IslandGlbAssetsHandle {
  readonly group: THREE.Group;
  readonly ensureLoaded: () => Promise<void>;
  readonly isLoaded: () => boolean;
  readonly isLoading: () => boolean;
  readonly update: (
    dt: number,
    oceanTimeSec: number,
    voyageDirection: IslandVoyageDirection,
    voyageProgress01: number,
  ) => void;
  readonly getShipPose: (outPos: THREE.Vector3) => number;
  readonly getSharkWorldPosition: (outPos: THREE.Vector3) => boolean;
  readonly setSharkWatercraftContext: (
    active: boolean,
    x: number,
    z: number,
    vx: number,
    vz: number,
    allowStalk: boolean,
    alertLevel?: number,
    surgeTimerSec?: number,
  ) => void;
  readonly triggerSharkBreach: (targetX: number, targetZ: number) => void;
  readonly triggerSharkFishingPass: (
    focusX: number,
    focusZ: number,
    dirX: number,
    dirZ: number,
  ) => void;
  readonly resetSharkPatrol: () => void;
  readonly consumeSharkBreachImpact: (outPos: THREE.Vector3) => boolean;
  readonly computeVoyageCamera: (
    mode: 'deck' | 'overview',
    lookYawOffset: number,
    lookPitchOffset: number,
    overviewDist: number,
    outPos: THREE.Vector3,
    outLookAt: THREE.Vector3,
  ) => boolean;
  readonly dispose: () => void;
}

const _box = new THREE.Box3();
const _size = new THREE.Vector3();
const _center = new THREE.Vector3();
const _localCam = new THREE.Vector3();
const _worldCamDir = new THREE.Vector3();
const _shipCenter = new THREE.Vector3();
const _sharkAiStepScratch: IslandSharkAiStepResult = {
  breachImpactNow: false,
  breachCompletedNow: false,
  isAirborne: false,
};

function resolvePublicAssetUrl(relativePath: string): string {
  const base =
    typeof import.meta !== 'undefined' &&
    import.meta.env &&
    typeof import.meta.env.BASE_URL === 'string' &&
    import.meta.env.BASE_URL.length > 0
      ? import.meta.env.BASE_URL
      : './';
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  return `${normalizedBase}${relativePath.replace(/^\/+/, '')}`;
}

/**
 * 読込 GLB の transmission をリセットし、iPad Air (M1 / WebGL2) 向けに PBR 正規化する。
 */
function sanitizeIslandGlbMaterials(root: THREE.Object3D): void {
  root.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) return;
    node.castShadow = false;
    node.receiveShadow = true;
    const mats = Array.isArray(node.material) ? node.material : [node.material];
    for (let i = 0; i < mats.length; i += 1) {
      const m = mats[i];
      if (!m) continue;
      if (
        'transmission' in m &&
        typeof (m as THREE.MeshPhysicalMaterial).transmission === 'number' &&
        (m as THREE.MeshPhysicalMaterial).transmission > 0
      ) {
        const pm = m as THREE.MeshPhysicalMaterial;
        pm.transmission = 0;
        pm.transparent = true;
        pm.opacity = Math.min(pm.opacity || 1, 0.52);
        pm.depthWrite = false;
      }
      if (
        m instanceof THREE.MeshStandardMaterial ||
        m instanceof THREE.MeshPhysicalMaterial
      ) {
        m.envMapIntensity = 0.85;
        m.metalness = Math.min(m.metalness, 0.45);
        m.roughness = Math.max(0.28, Math.min(0.92, m.roughness));
        m.needsUpdate = true;
      }
    }
  });
}

/**
 * Box3 実測で XZ 中心を原点、minY を 0（接地）へ正規化する。
 */
function normalizeByTargetHeight(
  raw: THREE.Object3D,
  targetHeightMeters: number,
  rotX = 0,
  rotY = 0,
): THREE.Group {
  const wrap = new THREE.Group();
  const orient = new THREE.Group();
  orient.rotation.set(rotX, rotY, 0);
  orient.add(raw);
  wrap.add(orient);

  wrap.updateMatrixWorld(true);
  _box.setFromObject(wrap);
  _box.getSize(_size);
  const scale = targetHeightMeters / Math.max(0.001, _size.y);
  orient.scale.setScalar(scale);

  wrap.updateMatrixWorld(true);
  _box.setFromObject(wrap);
  _box.getCenter(_center);
  orient.position.set(-_center.x, -_box.min.y, -_center.z);
  wrap.updateMatrixWorld(true);
  return wrap;
}

function normalizeByTargetWidth(
  raw: THREE.Object3D,
  targetWidthMeters: number,
  rotX = 0,
  rotY = 0,
): THREE.Group {
  const wrap = new THREE.Group();
  const orient = new THREE.Group();
  orient.rotation.set(rotX, rotY, 0);
  orient.add(raw);
  wrap.add(orient);

  wrap.updateMatrixWorld(true);
  _box.setFromObject(wrap);
  _box.getSize(_size);
  const span = Math.max(0.001, Math.max(_size.x, _size.z));
  const scale = targetWidthMeters / span;
  orient.scale.setScalar(scale);

  wrap.updateMatrixWorld(true);
  _box.setFromObject(wrap);
  _box.getCenter(_center);
  orient.position.set(-_center.x, -_box.min.y, -_center.z);
  wrap.updateMatrixWorld(true);
  return wrap;
}

function normalizeShipModel(raw: THREE.Object3D, targetLengthM: number): THREE.Group {
  const wrap = new THREE.Group();
  const orient = new THREE.Group();
  orient.rotation.y = Math.PI;
  orient.add(raw);
  wrap.add(orient);

  wrap.updateMatrixWorld(true);
  _box.setFromObject(wrap);
  _box.getSize(_size);
  if (_size.x > _size.z * 1.12) {
    orient.rotation.y += Math.PI * 0.5;
    wrap.updateMatrixWorld(true);
    _box.setFromObject(wrap);
    _box.getSize(_size);
  }
  const scale = targetLengthM / Math.max(0.001, Math.max(_size.x, _size.z));
  orient.scale.setScalar(scale);

  wrap.updateMatrixWorld(true);
  _box.setFromObject(wrap);
  _box.getCenter(_center);
  _box.getSize(_size);
  orient.position.set(-_center.x, -_box.min.y - _size.y * 0.14, -_center.z);
  wrap.updateMatrixWorld(true);
  return wrap;
}

function createFallbackShipMesh(): THREE.Group {
  const g = new THREE.Group();
  // quality-guard-ignore: pirate_ship.glb ロード完了前の数フレームのみ表示される一時フォールバック船
  const hullMat = new THREE.MeshStandardMaterial({ color: 0x6b4423, roughness: 0.78 });
  // quality-guard-ignore: pirate_ship.glb ロード完了前の数フレームのみ表示される一時フォールバック船
  const sailMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.8, side: THREE.DoubleSide });
  const hull = new THREE.Mesh(new THREE.BoxGeometry(4.8, 2.2, 16.0), hullMat);
  hull.position.y = 0.7;
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 9.5, 8), hullMat);
  mast.position.set(0, 5.2, 0.5);
  const sail = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 4.8), sailMat);
  sail.position.set(0, 6.2, 0.8);
  g.add(hull, mast, sail);
  return g;
}

/**
 * サメの背びれ周辺から後方へ広がる純白の V 字航跡テクスチャ（128×256・暗濁りゼロ）。
 */
function createSharkVWakeTexture(): THREE.CanvasTexture {
  const w = 128;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, w, h);
    const drawArm = (side: -1 | 1) => {
      for (let step = 0; step < 36; step += 1) {
        const t = step / 35;
        const y = h * (0.14 + t * 0.82);
        const spreadX = w * 0.5 + side * (4 + t * 49);
        const radius = 3.2 + t * 14.5;
        const alpha = (1 - t * 0.92) * 0.62 * (t < 0.08 ? t / 0.08 : 1);
        const grad = ctx.createRadialGradient(spreadX, y, 0.4, spreadX, y, radius);
        grad.addColorStop(0.0, `rgba(255, 255, 255, ${alpha.toFixed(3)})`);
        grad.addColorStop(0.45, `rgba(235, 250, 255, ${(alpha * 0.52).toFixed(3)})`);
        grad.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(spreadX, y, radius, 0, Math.PI * 2);
        ctx.fill();
      }
    };
    drawArm(-1);
    drawArm(1);
    // 背びれ直後の細い中央泡筋
    const centerGrad = ctx.createLinearGradient(w * 0.5, h * 0.14, w * 0.5, h * 0.82);
    centerGrad.addColorStop(0.0, 'rgba(255, 255, 255, 0.48)');
    centerGrad.addColorStop(0.55, 'rgba(240, 252, 255, 0.18)');
    centerGrad.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
    ctx.fillStyle = centerGrad;
    ctx.fillRect(w * 0.5 - 5, h * 0.14, 10, h * 0.68);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * 背びれ・尾びれが水面を切る箇所に追従する純白の泡リングテクスチャ（64×64）。
 */
function createSharkFoamRingTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, size, size);
    const g = ctx.createRadialGradient(32, 32, 5, 32, 32, 30);
    g.addColorStop(0.0, 'rgba(255, 255, 255, 0.12)');
    g.addColorStop(0.45, 'rgba(255, 255, 255, 0.92)');
    g.addColorStop(0.7, 'rgba(235, 250, 255, 0.42)');
    g.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * 水面下に沈んで透けるサメ胴体シルエット（64×128）。
 */
function createSharkSubmergedShadowTexture(): THREE.CanvasTexture {
  const w = 64;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, w, h);
    ctx.save();
    ctx.translate(w * 0.5, h * 0.48);
    ctx.scale(0.55, 1.0);
    const g = ctx.createRadialGradient(0, 0, 4, 0, 0, 52);
    g.addColorStop(0.0, 'rgba(3, 32, 52, 0.42)');
    g.addColorStop(0.6, 'rgba(4, 46, 68, 0.22)');
    g.addColorStop(1.0, 'rgba(4, 46, 68, 0.0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, 52, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function disposeObjectTree(root: THREE.Object3D): void {
  const geos = new Set<THREE.BufferGeometry>();
  const mats = new Set<THREE.Material>();
  const texs = new Set<THREE.Texture>();
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      if (obj.geometry) geos.add(obj.geometry);
      const ms = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (let i = 0; i < ms.length; i += 1) {
        const mat = ms[i];
        if (!mat) continue;
        mats.add(mat);
        const rec = mat as unknown as Record<string, unknown>;
        for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'aoMap']) {
          const v = rec[k];
          if (v instanceof THREE.Texture) texs.add(v);
        }
      }
    }
  });
  geos.forEach((g) => g.dispose());
  mats.forEach((m) => m.dispose());
  texs.forEach((t) => t.dispose());
}

/**
 * PHASE 6-ISLAND1a: しおかぜじまの全リアル GLB（ビーチパラソル・チェア・ボール・宝箱・巨岩・
 * 泳ぐホオジロザメ・遠景富士山・着岸/航海する海賊船）を遅延ロード・正規化・配置する。
 */
export function createIslandGlbAssets(
  parent: THREE.Group,
  collisionWorld: CollisionWorld,
): IslandGlbAssetsHandle {
  const group = new THREE.Group();
  group.name = 'IslandGlbAssets';
  parent.add(group);

  const shipPivot = new THREE.Group();
  shipPivot.name = 'IslandFerryShipPivot';
  shipPivot.position.set(
    ISLAND_DOCKED_SHIP_POSE.x,
    ISLAND_WATER_Y,
    ISLAND_DOCKED_SHIP_POSE.z,
  );
  shipPivot.rotation.y = ISLAND_DOCKED_SHIP_POSE.yaw;
  group.add(shipPivot);

  let shipFallback: THREE.Group | null = createFallbackShipMesh();
  shipPivot.add(shipFallback);

  let loaded = false;
  let loading = false;
  let disposed = false;
  let loadPromise: Promise<void> | null = null;

  let sharkRoot: THREE.Group | null = null;
  let sharkBodyPivot: THREE.Group | null = null;
  let sharkMixer: THREE.AnimationMixer | null = null;
  let sharkSwimAction: THREE.AnimationAction | null = null;
  let sharkNormalizedHeight = 1.66;
  const sharkAiState: IslandSharkAiState = createIslandSharkAiState();
  const sharkWatercraftCtx: {
    active: boolean;
    x: number;
    z: number;
    vx: number;
    vz: number;
    allowStalk: boolean;
    alertLevel: number;
    surgeTimerSec: number;
  } = {
    active: false,
    x: 0,
    z: 0,
    vx: 0,
    vz: 0,
    allowStalk: false,
    alertLevel: 0,
    surgeTimerSec: 0,
  };
  let pendingBreachImpact = false;
  let pendingBreachImpactX = 0;
  let pendingBreachImpactZ = 0;
  let fishingSharkPassActive = false;
  let fishingSharkPassTimerSec = 0;
  let fishingSharkPassDurationSec = 5.5;
  let fishingSharkStartX = 0;
  let fishingSharkStartZ = 0;
  let fishingSharkEndX = 0;
  let fishingSharkEndZ = 0;

  const sharkVWakeTex = createSharkVWakeTexture();
  const sharkFoamTex = createSharkFoamRingTexture();
  const sharkShadowTex = createSharkSubmergedShadowTexture();

  const sharkShadowGeo = new THREE.PlaneGeometry(2.1, 5.2);
  sharkShadowGeo.rotateX(-Math.PI * 0.5);
  const sharkShadowMat = new THREE.MeshBasicMaterial({
    map: sharkShadowTex,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
  });
  const sharkShadowMesh = new THREE.Mesh(sharkShadowGeo, sharkShadowMat);
  sharkShadowMesh.position.set(0, 0.015, 0.0);

  const sharkVWakeGeo = new THREE.PlaneGeometry(4.4, 7.8);
  sharkVWakeGeo.rotateX(-Math.PI * 0.5);
  const sharkVWakeMat = new THREE.MeshBasicMaterial({
    map: sharkVWakeTex,
    color: 0xffffff,
    transparent: true,
    opacity: 0.78,
    depthWrite: false,
  });
  const sharkVWakeMesh = new THREE.Mesh(sharkVWakeGeo, sharkVWakeMat);
  // canvas上側(V字先端)を +Z(背びれ側) へ向け、広がる尾側を -Z(後方) へ伸ばす
  sharkVWakeMesh.rotation.y = Math.PI;
  sharkVWakeMesh.position.set(0, 0.045, -2.5);

  const sharkFoamGeo = new THREE.PlaneGeometry(1.0, 1.0);
  sharkFoamGeo.rotateX(-Math.PI * 0.5);
  const sharkDorsalFoamMat = new THREE.MeshBasicMaterial({
    map: sharkFoamTex,
    color: 0xffffff,
    transparent: true,
    opacity: 0.68,
    depthWrite: false,
  });
  const sharkDorsalFoamMesh = new THREE.Mesh(sharkFoamGeo, sharkDorsalFoamMat);
  sharkDorsalFoamMesh.position.set(0, 0.055, 0.25);
  sharkDorsalFoamMesh.scale.set(1.75, 1, 1.95);

  const sharkTailFoamMat = new THREE.MeshBasicMaterial({
    map: sharkFoamTex,
    color: 0xffffff,
    transparent: true,
    opacity: 0.56,
    depthWrite: false,
  });
  const sharkTailFoamMesh = new THREE.Mesh(sharkFoamGeo, sharkTailFoamMat);
  sharkTailFoamMesh.position.set(0, 0.05, -2.25);
  sharkTailFoamMesh.scale.set(1.45, 1, 1.55);

  const sharkWakeGroup = new THREE.Group();
  sharkWakeGroup.name = 'IslandSharkWakeGroup';
  sharkWakeGroup.add(
    sharkShadowMesh,
    sharkVWakeMesh,
    sharkDorsalFoamMesh,
    sharkTailFoamMesh,
  );
  sharkWakeGroup.visible = false;
  group.add(sharkWakeGroup);

  let curShipX: number = ISLAND_DOCKED_SHIP_POSE.x;
  let curShipY: number = ISLAND_WATER_Y;
  let curShipZ: number = ISLAND_DOCKED_SHIP_POSE.z;
  let curShipYaw: number = ISLAND_DOCKED_SHIP_POSE.yaw;

  // FIX-ISLAND1a: GLB ロード完了前でもめり込みが起きないよう全岩・パラソル・チェア・宝箱のコライダーを即時登録
  const registerIslandRockColliders = () => {
    for (let i = 0; i < ISLAND_ROCK_PLACEMENTS.length; i += 1) {
      const rp = ISLAND_ROCK_PLACEMENTS[i];
      if (!rp.addCollider) continue;
      const tr = resolveIslandRockTransform(rp);
      collisionWorld.upsertCollider(
        `island_rock_${tr.id}`,
        tr.x,
        tr.z,
        tr.colliderWidth,
        tr.colliderDepth,
        tr.yaw,
        tr.colliderMinY,
        tr.colliderMaxY,
      );
    }
  };
  for (let i = 0; i < ISLAND_UMBRELLA_PLACEMENTS.length; i += 1) {
    const p = ISLAND_UMBRELLA_PLACEMENTS[i];
    const gy = sampleIslandGroundY(p.x, p.z);
    collisionWorld.upsertCollider(`island_umbrella_${i}`, p.x, p.z, 0.34, 0.34, 0, gy - 0.5, gy + 2.6);
  }
  for (let i = 0; i < ISLAND_CHAIR_PLACEMENTS.length; i += 1) {
    const p = ISLAND_CHAIR_PLACEMENTS[i];
    const gy = sampleIslandGroundY(p.x, p.z);
    collisionWorld.upsertCollider(`island_chair_${i}`, p.x, p.z, 1.02, 0.76, p.yaw, gy - 0.3, gy + 1.0);
  }
  {
    const daisY = sampleIslandGroundY(
      ISLAND_TREASURE_CHEST_PLACEMENT.x,
      ISLAND_TREASURE_CHEST_PLACEMENT.z,
    );
    collisionWorld.upsertCollider(
      'island_treasure_chest',
      ISLAND_TREASURE_CHEST_PLACEMENT.x,
      ISLAND_TREASURE_CHEST_PLACEMENT.z,
      1.4,
      1.15,
      ISLAND_TREASURE_CHEST_PLACEMENT.yaw,
      daisY - 0.2,
      daisY + 1.5,
    );
  }
  registerIslandRockColliders();

  const ensureLoaded = (): Promise<void> => {
    if (loaded) return Promise.resolve();
    if (loadPromise) return loadPromise;
    loading = true;
    const loader = getGltfLoader();

    const loadSafe = async (relUrl: string) => {
      try {
        return await loader.loadAsync(resolvePublicAssetUrl(relUrl));
      } catch (err) {
        console.warn(`[islandGlbAssets] Failed to load ${relUrl}:`, err);
        return null;
      }
    };

    loadPromise = Promise.all([
      loadSafe('assets/island/beach_umbrella.glb'),
      loadSafe('assets/island/beach_chair.glb'),
      loadSafe('assets/island/beach_ball.glb'),
      loadSafe('assets/island/tresure_chest.glb'),
      loadSafe('assets/island/gray_big_rock.glb'),
      loadSafe('assets/island/great_white_shark.glb'),
      loadSafe('assets/buildings/mount_fuji_volcano_wide_area_model_-_japan.glb'),
      loadSafe('assets/bayside/pirate_ship.glb'),
    ]).then(([umbrellaG, chairG, ballG, chestG, rockG, sharkG, fujiG, shipG]) => {
      loading = false;
      loaded = true;
      if (disposed) return;

      // 1) ビーチパラソル × 6
      if (umbrellaG) {
        sanitizeIslandGlbMaterials(umbrellaG.scene);
        const tpl = normalizeByTargetHeight(umbrellaG.scene, 2.75);
        for (let i = 0; i < ISLAND_UMBRELLA_PLACEMENTS.length; i += 1) {
          const p = ISLAND_UMBRELLA_PLACEMENTS[i];
          const inst = i === 0 ? tpl : tpl.clone(true);
          const gy = sampleIslandGroundY(p.x, p.z);
          inst.position.set(p.x, gy - 0.08, p.z);
          inst.rotation.y = p.yaw;
          inst.scale.setScalar(p.scale);
          group.add(inst);
          collisionWorld.upsertCollider(`island_umbrella_${i}`, p.x, p.z, 0.34, 0.34, 0, gy - 0.5, gy + 2.6);
        }
      }

      // 2) ビーチチェア × 8（raw dims ~0.10m → 高さ 0.85m へ厳密正規化）
      if (chairG) {
        sanitizeIslandGlbMaterials(chairG.scene);
        const tpl = normalizeByTargetHeight(chairG.scene, 0.85);
        for (let i = 0; i < ISLAND_CHAIR_PLACEMENTS.length; i += 1) {
          const p = ISLAND_CHAIR_PLACEMENTS[i];
          const inst = i === 0 ? tpl : tpl.clone(true);
          const gy = sampleIslandGroundY(p.x, p.z);
          inst.position.set(p.x, gy - 0.02, p.z);
          inst.rotation.y = p.yaw;
          inst.scale.setScalar(p.scale);
          group.add(inst);
          collisionWorld.upsertCollider(`island_chair_${i}`, p.x, p.z, 1.02, 0.76, p.yaw, gy - 0.3, gy + 1.0);
        }
      }

      // 3) ビーチボール × 4
      if (ballG) {
        sanitizeIslandGlbMaterials(ballG.scene);
        const tpl = normalizeByTargetHeight(ballG.scene, 0.52);
        for (let i = 0; i < ISLAND_BALL_PLACEMENTS.length; i += 1) {
          const p = ISLAND_BALL_PLACEMENTS[i];
          const inst = i === 0 ? tpl : tpl.clone(true);
          const gy = sampleIslandGroundY(p.x, p.z);
          inst.position.set(p.x, gy - 0.01, p.z);
          inst.rotation.set(0.2 * i, p.yaw, 0.1 * i);
          inst.scale.setScalar(p.scale);
          group.add(inst);
        }
      }

      // 4) 海賊の宝箱 × 1（KHR_materials_pbrSpecularGlossiness 互換プラグインでロード済み）
      if (chestG) {
        sanitizeIslandGlbMaterials(chestG.scene);
        const chest = normalizeByTargetWidth(
          chestG.scene,
          ISLAND_TREASURE_CHEST_PLACEMENT.targetWidth,
        );
        const daisY = sampleIslandGroundY(
          ISLAND_TREASURE_CHEST_PLACEMENT.x,
          ISLAND_TREASURE_CHEST_PLACEMENT.z,
        );
        chest.position.set(
          ISLAND_TREASURE_CHEST_PLACEMENT.x,
          daisY + 0.17,
          ISLAND_TREASURE_CHEST_PLACEMENT.z,
        );
        chest.rotation.y = ISLAND_TREASURE_CHEST_PLACEMENT.yaw;
        group.add(chest);
        collisionWorld.upsertCollider(
          'island_treasure_chest',
          ISLAND_TREASURE_CHEST_PLACEMENT.x,
          ISLAND_TREASURE_CHEST_PLACEMENT.z,
          1.4,
          1.15,
          ISLAND_TREASURE_CHEST_PLACEMENT.yaw,
          daisY - 0.2,
          daisY + 1.5,
        );
      }

      // 5) 海岸・入り江・岩の門・高台崖の巨岩 × 15（raw minY を Box3 で 0 接地正規化＋9点 minGroundY 深く埋め込み）
      if (rockG) {
        sanitizeIslandGlbMaterials(rockG.scene);
        rockG.scene.traverse((node) => {
          if (!(node instanceof THREE.Mesh)) return;
          const mats = Array.isArray(node.material) ? node.material : [node.material];
          for (let i = 0; i < mats.length; i += 1) {
            const m = mats[i];
            if (m) {
              m.side = THREE.DoubleSide;
              m.needsUpdate = true;
            }
          }
        });
        const baseRock = normalizeByTargetWidth(rockG.scene, 10.0);
        for (let i = 0; i < ISLAND_ROCK_PLACEMENTS.length; i += 1) {
          const rp = ISLAND_ROCK_PLACEMENTS[i];
          const tr = resolveIslandRockTransform(rp);
          const inst = i === 0 ? baseRock : baseRock.clone(true);
          inst.position.set(tr.x, tr.baseY, tr.z);
          inst.rotation.set(0, tr.yaw, 0);
          inst.scale.setScalar(tr.scaleFactor);
          group.add(inst);
        }
        registerIslandRockColliders();
      }

      // 6) ホオジロザメ（raw 長軸が +Y のため +PI/2 X回転ガード付きで水平化＋実測喫水＋Swim アニメ再生）
      if (sharkG) {
        sanitizeIslandGlbMaterials(sharkG.scene);
        const cloned = SkeletonUtils.clone(sharkG.scene);
        cloned.traverse((n) => {
          if (n instanceof THREE.Mesh) n.frustumCulled = false;
        });
        const rawWrap = new THREE.Group();
        rawWrap.add(cloned);
        rawWrap.updateMatrixWorld(true);
        _box.setFromObject(rawWrap);
        _box.getSize(_size);
        const needsPitchFix = _size.y > _size.z * 1.25;
        const normalized = normalizeByTargetWidth(
          cloned,
          ISLAND_SHARK_ORBIT.targetLengthMeters,
          needsPitchFix ? Math.PI * 0.5 : 0,
          0,
        );
        normalized.updateMatrixWorld(true);
        _box.setFromObject(normalized);
        _box.getSize(_size);
        sharkNormalizedHeight = Math.max(0.6, _size.y);

        sharkBodyPivot = new THREE.Group();
        sharkBodyPivot.name = 'IslandSharkBodyPivot';
        sharkBodyPivot.add(normalized);

        sharkRoot = new THREE.Group();
        sharkRoot.name = 'IslandSharkRoot';
        sharkRoot.add(sharkBodyPivot);

        sharkWakeGroup.visible = true;
        group.add(sharkRoot);

        if (sharkG.animations.length > 0) {
          const swimClip =
            sharkG.animations.find((a) => /swim/i.test(a.name)) ?? sharkG.animations[0];
          sharkMixer = new THREE.AnimationMixer(cloned);
          const action = sharkMixer.clipAction(swimClip);
          action.timeScale = 1.15;
          action.play();
          sharkSwimAction = action;
        }
      }

      // 7) 遠景の富士山（既存 buildings/ から共有・重複配置なし・大気遠近フォグON）
      if (fujiG) {
        sanitizeIslandGlbMaterials(fujiG.scene);
        fujiG.scene.traverse((node) => {
          if (node instanceof THREE.Mesh) {
            const ms = Array.isArray(node.material) ? node.material : [node.material];
            for (const m of ms) {
              if (m instanceof THREE.MeshStandardMaterial) {
                m.fog = true;
                m.roughness = 0.92;
                m.metalness = 0.0;
                m.envMapIntensity = 0.68;
              }
            }
          }
        });
        const fuji = normalizeByTargetWidth(
          fujiG.scene,
          ISLAND_MOUNT_FUJI_SPEC.targetWidthMeters,
        );
        fuji.name = 'IslandDistantMtFuji';
        fuji.position.set(
          ISLAND_MOUNT_FUJI_SPEC.x,
          ISLAND_MOUNT_FUJI_SPEC.y,
          ISLAND_MOUNT_FUJI_SPEC.z,
        );
        fuji.rotation.y = ISLAND_MOUNT_FUJI_SPEC.yaw;
        group.add(fuji);
      }

      // 8) 桟橋着岸＆往復航海の海賊船（bayside/pirate_ship.glb 共有）
      if (shipG) {
        sanitizeIslandGlbMaterials(shipG.scene);
        shipG.scene.traverse((node) => {
          if (node instanceof THREE.Mesh) {
            const ms = Array.isArray(node.material) ? node.material : [node.material];
            for (const m of ms) {
              if (m instanceof THREE.MeshStandardMaterial) {
                m.metalness = Math.min(m.metalness, 0.24);
                m.roughness = Math.max(0.42, Math.min(0.84, m.roughness));
                if (m.color.r < 0.02 && m.color.g < 0.02 && m.color.b < 0.02) {
                  m.color.setRGB(0.09, 0.06, 0.04);
                }
              }
            }
          }
        });
        const ship = normalizeShipModel(shipG.scene, ISLAND_DOCKED_SHIP_POSE.length);
        if (shipFallback) {
          shipPivot.remove(shipFallback);
          disposeObjectTree(shipFallback);
          shipFallback = null;
        }
        shipPivot.add(ship);
      }
    });

    return loadPromise;
  };

  return {
    group,
    ensureLoaded,
    isLoaded: () => loaded,
    isLoading: () => loading,
    update: (
      dt: number,
      oceanTimeSec: number,
      voyageDirection: IslandVoyageDirection,
      voyageProgress01: number,
    ) => {
      const safeDt = Math.max(0, Math.min(0.05, dt));

      // サメの回遊・追跡・飛びかかり（breach）＆水面下喫水＋泳ぎアニメ＋白い V 字航跡
      if (sharkRoot) {
        if (fishingSharkPassActive && !sharkWatercraftCtx.active) {
          fishingSharkPassTimerSec += safeDt;
          const pt = Math.min(1, fishingSharkPassTimerSec / fishingSharkPassDurationSec);
          const sx = fishingSharkStartX + (fishingSharkEndX - fishingSharkStartX) * pt;
          const sz = fishingSharkStartZ + (fishingSharkEndZ - fishingSharkStartZ) * pt;
          const wave = sampleIslandOceanWaveOffset(sx, sz, oceanTimeSec);
          const waterSurfaceY = ISLAND_WATER_Y + wave;
          const passYaw = Math.atan2(
            fishingSharkEndX - fishingSharkStartX,
            fishingSharkEndZ - fishingSharkStartZ,
          );
          const submerge = sharkNormalizedHeight * ISLAND_SHARK_ORBIT.submergeHeightRatio;
          sharkAiState.x = sx;
          sharkAiState.z = sz;
          sharkAiState.y = waterSurfaceY - submerge + 0.08;
          sharkAiState.yaw = passYaw;
          sharkAiState.pitchRad = Math.sin(oceanTimeSec * 1.8) * 0.04;
          sharkAiState.rollRad = 0.05;
          sharkAiState.dorsalAlert01 = 0.85;
          _sharkAiStepScratch.breachImpactNow = false;
          _sharkAiStepScratch.breachCompletedNow = false;
          _sharkAiStepScratch.isAirborne = false;
          if (pt >= 1) {
            fishingSharkPassActive = false;
          }
        } else {
          const craftTarget: IslandSharkAiCraftTarget | null = sharkWatercraftCtx.active
            ? sharkWatercraftCtx
            : null;
          stepIslandSharkAi(
            sharkAiState,
            safeDt,
            oceanTimeSec,
            sharkNormalizedHeight,
            craftTarget,
            _sharkAiStepScratch,
          );

          if (_sharkAiStepScratch.breachImpactNow) {
            pendingBreachImpact = true;
            pendingBreachImpactX = sharkAiState.x;
            pendingBreachImpactZ = sharkAiState.z;
          }
        }

        const wave = sampleIslandOceanWaveOffset(sharkAiState.x, sharkAiState.z, oceanTimeSec);
        const waterSurfaceY = ISLAND_WATER_Y + wave;

        sharkRoot.position.set(sharkAiState.x, sharkAiState.y, sharkAiState.z);
        sharkRoot.rotation.y = sharkAiState.yaw;

        if (sharkBodyPivot) {
          if (sharkAiState.mode === 'breach') {
            sharkBodyPivot.rotation.set(
              sharkAiState.pitchRad,
              0,
              sharkAiState.rollRad,
            );
          } else {
            const swayPhase = oceanTimeSec * ISLAND_SHARK_ORBIT.swaySpeedRadSec;
            const alertAmp = 1.0 + sharkAiState.dorsalAlert01 * 0.55;
            sharkBodyPivot.rotation.set(
              sharkAiState.pitchRad,
              Math.sin(swayPhase) * ISLAND_SHARK_ORBIT.swayYawAmplitudeRad * alertAmp,
              sharkAiState.rollRad +
                Math.sin(swayPhase - 0.65) * ISLAND_SHARK_ORBIT.swayRollAmplitudeRad * alertAmp,
            );
          }
        }

        if (sharkSwimAction) {
          sharkSwimAction.timeScale =
            sharkAiState.mode === 'breach'
              ? 2.4
              : sharkAiState.mode === 'stalk'
                ? 1.15 + sharkAiState.dorsalAlert01 * 0.75
                : 1.15;
        }
        sharkMixer?.update(safeDt);

        if (_sharkAiStepScratch.isAirborne) {
          sharkWakeGroup.visible = false;
        } else {
          sharkWakeGroup.visible = true;
          sharkWakeGroup.position.set(sharkAiState.x, waterSurfaceY, sharkAiState.z);
          sharkWakeGroup.rotation.y = sharkAiState.yaw;

          const wakePulse = Math.sin(oceanTimeSec * ISLAND_SHARK_ORBIT.swaySpeedRadSec);
          const stalkBoost = 1.0 + sharkAiState.dorsalAlert01 * 0.25;
          sharkVWakeMesh.scale.set(
            (0.95 + 0.08 * wakePulse) * stalkBoost,
            1,
            (0.96 + 0.06 * wakePulse) * stalkBoost,
          );
          sharkVWakeMat.opacity = Math.min(0.92, (0.7 + 0.12 * wakePulse) * stalkBoost);
          const dorsalPulse = (0.92 + 0.12 * wakePulse) * stalkBoost;
          sharkDorsalFoamMesh.scale.set(1.75 * dorsalPulse, 1, 1.95 * dorsalPulse);
          sharkDorsalFoamMat.opacity = Math.min(0.92, (0.6 + 0.14 * wakePulse) * stalkBoost);
          const tailPulse =
            0.9 + 0.18 * Math.sin(oceanTimeSec * ISLAND_SHARK_ORBIT.swaySpeedRadSec + 1.2);
          sharkTailFoamMesh.scale.set(1.45 * tailPulse, 1, 1.55 * tailPulse);
          sharkTailFoamMat.opacity = Math.min(
            0.85,
            (0.48 + 0.16 * Math.abs(wakePulse)) * stalkBoost,
          );
        }
      }

      // 海賊船の着岸待機 / 往復航路アニメ
      if (voyageDirection === 'to_island') {
        const t = Math.max(0, Math.min(1, voyageProgress01));
        const ease = t * t * (3 - 2 * t);
        curShipX = -126.0 + (ISLAND_DOCKED_SHIP_POSE.x - -126.0) * ease;
        curShipZ = 148.0 + (ISLAND_DOCKED_SHIP_POSE.z - 148.0) * ease;
        curShipYaw = Math.atan2(
          ISLAND_DOCKED_SHIP_POSE.x - -126.0,
          ISLAND_DOCKED_SHIP_POSE.z - 148.0,
        );
      } else if (voyageDirection === 'to_takeshiba') {
        const t = Math.max(0, Math.min(1, voyageProgress01));
        const ease = t * t * (3 - 2 * t);
        curShipX = ISLAND_DOCKED_SHIP_POSE.x + (-132.0 - ISLAND_DOCKED_SHIP_POSE.x) * ease;
        curShipZ = ISLAND_DOCKED_SHIP_POSE.z + (152.0 - ISLAND_DOCKED_SHIP_POSE.z) * ease;
        curShipYaw = Math.atan2(
          -132.0 - ISLAND_DOCKED_SHIP_POSE.x,
          152.0 - ISLAND_DOCKED_SHIP_POSE.z,
        );
      } else {
        curShipX = ISLAND_DOCKED_SHIP_POSE.x;
        curShipZ = ISLAND_DOCKED_SHIP_POSE.z;
        curShipYaw = ISLAND_DOCKED_SHIP_POSE.yaw;
      }

      const shipWave = sampleIslandOceanWaveOffset(curShipX, curShipZ, oceanTimeSec);
      curShipY = ISLAND_WATER_Y + shipWave;
      shipPivot.position.set(curShipX, curShipY, curShipZ);
      shipPivot.rotation.set(
        Math.sin(oceanTimeSec * 1.1) * 0.018,
        curShipYaw,
        Math.sin(oceanTimeSec * 0.9 + 0.6) * 0.025,
      );
      shipPivot.updateMatrixWorld(true);
    },
    getShipPose: (outPos: THREE.Vector3) => {
      outPos.set(curShipX, curShipY, curShipZ);
      return curShipYaw;
    },
    getSharkWorldPosition: (outPos: THREE.Vector3) => {
      if (!sharkRoot) return false;
      outPos.set(
        sharkRoot.position.x,
        sharkRoot.position.y + sharkNormalizedHeight * 0.72,
        sharkRoot.position.z,
      );
      return true;
    },
    setSharkWatercraftContext: (
      active: boolean,
      x: number,
      z: number,
      vx: number,
      vz: number,
      allowStalk: boolean,
      alertLevel = 0,
      surgeTimerSec = 0,
    ) => {
      sharkWatercraftCtx.active = active;
      sharkWatercraftCtx.x = x;
      sharkWatercraftCtx.z = z;
      sharkWatercraftCtx.vx = vx;
      sharkWatercraftCtx.vz = vz;
      sharkWatercraftCtx.allowStalk = allowStalk;
      sharkWatercraftCtx.alertLevel = alertLevel;
      sharkWatercraftCtx.surgeTimerSec = surgeTimerSec;
    },
    triggerSharkBreach: (targetX: number, targetZ: number) => {
      fishingSharkPassActive = false;
      pendingBreachImpact = false;
      startIslandSharkBreach(sharkAiState, targetX, targetZ);
      if (sharkRoot) {
        sharkRoot.position.set(sharkAiState.x, sharkAiState.y, sharkAiState.z);
        sharkRoot.rotation.y = sharkAiState.yaw;
      }
    },
    triggerSharkFishingPass: (
      focusX: number,
      focusZ: number,
      dirX: number,
      dirZ: number,
    ) => {
      const len = Math.hypot(dirX, dirZ) || 1;
      const nx = dirX / len;
      const nz = dirZ / len;
      fishingSharkStartX = focusX - nx * 16.0;
      fishingSharkStartZ = focusZ - nz * 16.0;
      fishingSharkEndX = focusX + nx * 16.0;
      fishingSharkEndZ = focusZ + nz * 16.0;
      fishingSharkPassTimerSec = 0;
      fishingSharkPassDurationSec = 5.5;
      fishingSharkPassActive = true;
    },
    resetSharkPatrol: () => {
      fishingSharkPassActive = false;
      pendingBreachImpact = false;
      resetIslandSharkAi(sharkAiState);
      sharkWatercraftCtx.active = false;
      sharkWatercraftCtx.allowStalk = false;
      sharkWatercraftCtx.alertLevel = 0;
      sharkWatercraftCtx.surgeTimerSec = 0;
      if (sharkRoot) {
        sharkRoot.position.set(sharkAiState.x, sharkAiState.y, sharkAiState.z);
        sharkRoot.rotation.y = sharkAiState.yaw;
      }
      if (sharkBodyPivot) {
        sharkBodyPivot.rotation.set(0, 0, sharkAiState.rollRad);
      }
      if (sharkSwimAction) {
        sharkSwimAction.timeScale = 1.15;
      }
    },
    consumeSharkBreachImpact: (outPos: THREE.Vector3) => {
      if (!pendingBreachImpact) return false;
      pendingBreachImpact = false;
      outPos.set(pendingBreachImpactX, ISLAND_WATER_Y, pendingBreachImpactZ);
      return true;
    },
    computeVoyageCamera: (
      mode: 'deck' | 'overview',
      lookYawOffset: number,
      lookPitchOffset: number,
      overviewDist: number,
      outPos: THREE.Vector3,
      outLookAt: THREE.Vector3,
    ) => {
      _shipCenter.set(curShipX, curShipY + 3.2, curShipZ);
      if (mode === 'deck') {
        _localCam.set(0, 4.9, 1.4);
        outPos.copy(_localCam).applyMatrix4(shipPivot.matrixWorld);
        const effYaw = curShipYaw + lookYawOffset;
        _worldCamDir.set(
          Math.sin(effYaw) * Math.cos(lookPitchOffset),
          Math.sin(lookPitchOffset),
          Math.cos(effYaw) * Math.cos(lookPitchOffset),
        );
        outLookAt.copy(outPos).addScaledVector(_worldCamDir, 30.0);
      } else {
        const yaw = curShipYaw + Math.PI * 0.72 + lookYawOffset;
        const pitch = Math.max(0.18, Math.min(0.68, 0.34 + lookPitchOffset));
        const d = Math.max(16.0, Math.min(40.0, overviewDist));
        outPos.set(
          _shipCenter.x + Math.sin(yaw) * Math.cos(pitch) * d,
          _shipCenter.y + Math.sin(pitch) * d + 2.5,
          _shipCenter.z + Math.cos(yaw) * Math.cos(pitch) * d,
        );
        outLookAt.copy(_shipCenter);
      }
      return true;
    },
    dispose: () => {
      disposed = true;
      sharkMixer?.stopAllAction();
      sharkShadowGeo.dispose();
      sharkShadowMat.dispose();
      sharkVWakeGeo.dispose();
      sharkVWakeMat.dispose();
      sharkFoamGeo.dispose();
      sharkDorsalFoamMat.dispose();
      sharkTailFoamMat.dispose();
      sharkVWakeTex.dispose();
      sharkFoamTex.dispose();
      sharkShadowTex.dispose();
      disposeObjectTree(group);
      group.removeFromParent();
    },
  };
}
