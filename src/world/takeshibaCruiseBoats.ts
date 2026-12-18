import * as THREE from 'three';
import { getGltfLoader } from '../engine/loaders';
import { mergeSimpleGeometries } from './infraGeometry';
import {
  TAKESHIBA_BOATS,
  TAKESHIBA_CRUISE_ROUTE_POINTS,
  TAKESHIBA_PASSING_BOAT_ORBIT,
  TAKESHIBA_WATER_Y,
  sampleTakeshibaOceanWaveOffset,
} from './takeshibaBaysideConfig';

export type CruiseCameraMode = 'deck' | 'overview';

export interface TakeshibaCruiseBoatsHandle {
  readonly group: THREE.Group;
  readonly ensureModelsLoaded: () => void;
  readonly update: (
    dt: number,
    isCruising: boolean,
    cruiseProgress01: number,
    oceanTimeSec?: number,
  ) => void;
  readonly setNightFactor: (factor: number) => void;
  readonly resetToDock: () => void;
  readonly getHeroShipPose: (outPos: THREE.Vector3) => number;
  readonly getCruiseSpeed01: () => number;
  readonly computeCruiseCamera: (
    mode: CruiseCameraMode,
    lookYawOffset: number,
    lookPitchOffset: number,
    overviewDist: number,
    outPos: THREE.Vector3,
    outLookAt: THREE.Vector3,
  ) => void;
  readonly dispose: () => void;
}

const HERO_SHIP_TARGET_LENGTH_M = 20.5;
const HERO_FALLBACK_TOW_LENGTH_M = 18.5;
const PASSING_BOAT_TARGET_LENGTH_M =
  TAKESHIBA_PASSING_BOAT_ORBIT.targetLengthMeters;

const WAKE_TOTAL_PARTICLES = 148;
const WAKE_HERO_SLOTS = 120;
const WAKE_LIFETIME_SEC = 2.85;

const _boxScratch = new THREE.Box3();
const _sizeScratch = new THREE.Vector3();
const _centerScratch = new THREE.Vector3();
const _curvePosA = new THREE.Vector3();
const _curvePosB = new THREE.Vector3();
const _localCamPos = new THREE.Vector3();
const _worldCamDir = new THREE.Vector3();
const _worldShipCenter = new THREE.Vector3();
const _sternWorld = new THREE.Vector3();
const _unlitBlack = new THREE.Color(0x000000);
const _warmLanternColor = new THREE.Color(0xffb84d);

function resolvePublicAssetUrl(relativePath: string): string {
  const base =
    typeof import.meta !== 'undefined' &&
    import.meta.env &&
    typeof import.meta.env.BASE_URL === 'string' &&
    import.meta.env.BASE_URL.length > 0
      ? import.meta.env.BASE_URL
      : './';
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  const normalizedPath = relativePath.replace(/^\/+/, '');
  return `${normalizedBase}${normalizedPath}`;
}

function normalizeAngle(rad: number): number {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function lerpAngle(a: number, b: number, t: number): number {
  return normalizeAngle(a + normalizeAngle(b - a) * t);
}

/**
 * 出航時（序盤）と着岸時（終盤）を緩やかに加減速する単調写像 [0,1] -> [0,1]。
 */
function easeCruiseProgress(p: number): number {
  const t = Math.max(0, Math.min(1, p));
  // 穏やかな sin ブレンドで離岸・着岸を滑らかに（中央区間はほぼ等速で景色を堪能）
  return t - (0.045 / (Math.PI * 2)) * Math.sin(t * Math.PI * 2);
}

/**
 * 読み込み済み船 GLB の安全マテリアル補正・transmission リセット・PBR 正規化。
 */
function sanitizeShipMaterials(
  root: THREE.Object3D,
  kind: 'pirate' | 'tow_boat',
): void {
  root.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) return;
    node.castShadow = false;
    node.receiveShadow = true;
    node.frustumCulled = true;

    const mats = Array.isArray(node.material) ? node.material : [node.material];
    for (let i = 0; i < mats.length; i += 1) {
      const m = mats[i];
      if (!m) continue;

      // KHR_materials_transmission による iPad WebGL2 二重パス暗転・描画崩れを防止
      if (
        'transmission' in m &&
        typeof (m as THREE.MeshPhysicalMaterial).transmission === 'number' &&
        (m as THREE.MeshPhysicalMaterial).transmission > 0
      ) {
        const pm = m as THREE.MeshPhysicalMaterial;
        pm.transmission = 0;
        pm.transparent = true;
        pm.opacity = Math.min(pm.opacity || 1, 0.52);
        pm.roughness = Math.min(pm.roughness ?? 0.2, 0.18);
        pm.metalness = 0.08;
        pm.depthWrite = false;
      }

      if (
        m instanceof THREE.MeshStandardMaterial ||
        m instanceof THREE.MeshPhysicalMaterial
      ) {
        m.envMapIntensity = 0.86;
        if (kind === 'pirate') {
          // pirate_ship.glb の無テクスチャ木造船体・帆は未指定 metalness(既定1.0) による黒潰れを防ぐ
          const lowerName = (m.name || '').toLowerCase();
          const isBrass = lowerName === 'mat.7';
          if (isBrass) {
            m.metalness = 0.36;
            m.roughness = 0.42;
          } else {
            m.metalness = Math.min(m.metalness, 0.22);
            m.roughness = Math.min(0.84, Math.max(0.42, m.roughness));
          }
          // 極端に暗い木材色（リニア 0.002 等）を日中でも木造シルエットが映えるよう控えめに底上げ
          if (
            m.color.r < 0.02 &&
            m.color.g < 0.02 &&
            m.color.b < 0.02 &&
            lowerName !== 'mat.2'
          ) {
            m.color.setRGB(0.08, 0.055, 0.038);
          }
        } else {
          // tow_boat_lite.glb: RGBA アトラスのアルファソート反転を防ぎ輪郭をくっきり描画
          m.metalness = Math.min(m.metalness, 0.26);
          m.roughness = Math.min(0.82, Math.max(0.38, m.roughness));
          if (m.transparent && m.map) {
            m.transparent = false;
            m.alphaTest = 0.42;
            m.depthWrite = true;
            m.side = THREE.DoubleSide;
          }
        }
        m.needsUpdate = true;
      }
    }
  });
}

/**
 * バウンディングボックスから目標全長・進行方向(+Z)・喫水線 Y=0 へ自動正規化してラップする。
 */
function normalizeShipModelToGroup(
  rawScene: THREE.Object3D,
  targetLengthMeters: number,
  bowYawOffsetRad: number,
  draftRatioOfHeight: number,
): THREE.Group {
  const wrapper = new THREE.Group();
  const orientGroup = new THREE.Group();
  orientGroup.rotation.y = bowYawOffsetRad;
  orientGroup.add(rawScene);
  wrapper.add(orientGroup);

  wrapper.updateMatrixWorld(true);
  _boxScratch.setFromObject(wrapper);
  _boxScratch.getSize(_sizeScratch);

  // 長手軸が X だった場合は +Z 向きへ自動90度回転して補正
  if (_sizeScratch.x > _sizeScratch.z * 1.12) {
    orientGroup.rotation.y += Math.PI * 0.5;
    wrapper.updateMatrixWorld(true);
    _boxScratch.setFromObject(wrapper);
    _boxScratch.getSize(_sizeScratch);
  }

  const rawLength = Math.max(0.001, Math.max(_sizeScratch.x, _sizeScratch.z));
  const scaleFactor = targetLengthMeters / rawLength;
  orientGroup.scale.setScalar(scaleFactor);

  wrapper.updateMatrixWorld(true);
  _boxScratch.setFromObject(wrapper);
  _boxScratch.getCenter(_centerScratch);
  _boxScratch.getSize(_sizeScratch);

  // XZ 中心を原点へ揃え、喫水線（全高の draftRatioOfHeight）が Y=0（海面高さ）に一致するよう配置
  orientGroup.position.set(
    -_centerScratch.x,
    -_boxScratch.min.y - _sizeScratch.y * draftRatioOfHeight,
    -_centerScratch.z,
  );
  wrapper.updateMatrixWorld(true);
  return wrapper;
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
        for (const k of [
          'map',
          'normalMap',
          'roughnessMap',
          'metalnessMap',
          'emissiveMap',
          'aoMap',
        ]) {
          const val = rec[k];
          if (val instanceof THREE.Texture) {
            texs.add(val);
          }
        }
      }
    }
  });
  geos.forEach((g) => g.dispose());
  mats.forEach((m) => m.dispose());
  texs.forEach((t) => t.dispose());
}

/**
 * 読込待機中・通信失敗時用の軽量フォールバック帆船（マスト・帆・テーパー船首・木製甲板）。
 */
function createFallbackCruiseShip(
  targetLength: number,
  ownedGeos: THREE.BufferGeometry[],
  ownedMats: THREE.Material[],
): THREE.Group {
  const g = new THREE.Group();
  g.name = 'FallbackCruiseShip';

  const makeBox = (
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    rx = 0,
  ): THREE.BufferGeometry => {
    const geo = new THREE.BoxGeometry(w, h, d);
    if (rx !== 0) geo.rotateX(rx);
    geo.translate(x, y, z);
    return geo;
  };
  const makeCyl = (
    rt: number,
    rb: number,
    h: number,
    seg: number,
    x: number,
    y: number,
    z: number,
    rx = 0,
  ): THREE.BufferGeometry => {
    const geo = new THREE.CylinderGeometry(rt, rb, h, seg);
    if (rx !== 0) geo.rotateX(rx);
    geo.translate(x, y, z);
    return geo;
  };

  const s = targetLength / 20.0;
  const woodDarkMat = new THREE.MeshStandardMaterial({
    color: 0x4b2e1e,
    roughness: 0.78,
    metalness: 0.08,
    envMapIntensity: 0.85,
  });
  const woodDeckMat = new THREE.MeshStandardMaterial({
    color: 0x92623c,
    roughness: 0.74,
    metalness: 0.06,
    envMapIntensity: 0.85,
  });
  const sailCanvasMat = new THREE.MeshStandardMaterial({
    color: 0xf8f4e8,
    roughness: 0.82,
    metalness: 0.02,
    side: THREE.DoubleSide,
    envMapIntensity: 0.82,
  });
  ownedMats.push(woodDarkMat, woodDeckMat, sailCanvasMat);

  const hullParts: THREE.BufferGeometry[] = [
    makeBox(5.4 * s, 2.2 * s, 12.0 * s, 0, 0.55 * s, -0.8 * s),
    makeCyl(0.35 * s, 2.75 * s, 5.4 * s, 6, 0, 0.75 * s, 7.2 * s, Math.PI * 0.5),
    makeBox(5.0 * s, 1.8 * s, 4.4 * s, 0, 2.2 * s, -5.0 * s),
    // バウスプリット＆マスト2本
    makeCyl(0.14 * s, 0.24 * s, 5.2 * s, 8, 0, 2.4 * s, 10.0 * s, Math.PI * 0.38),
    makeCyl(0.18 * s, 0.28 * s, 10.5 * s, 8, 0, 6.2 * s, 1.2 * s),
    makeCyl(0.16 * s, 0.24 * s, 8.6 * s, 8, 0, 5.8 * s, -3.4 * s),
  ];
  const hullGeo = mergeSimpleGeometries(hullParts, true);
  ownedGeos.push(hullGeo);
  const hullMesh = new THREE.Mesh(hullGeo, woodDarkMat);
  hullMesh.castShadow = false;
  hullMesh.receiveShadow = true;
  g.add(hullMesh);

  const deckParts: THREE.BufferGeometry[] = [
    makeBox(4.8 * s, 0.24 * s, 11.2 * s, 0, 1.72 * s, -0.6 * s),
    makeBox(4.6 * s, 0.22 * s, 4.2 * s, 0, 3.16 * s, -5.0 * s),
  ];
  const deckGeo = mergeSimpleGeometries(deckParts, true);
  ownedGeos.push(deckGeo);
  g.add(new THREE.Mesh(deckGeo, woodDeckMat));

  const sailParts: THREE.BufferGeometry[] = [
    makeBox(5.6 * s, 3.6 * s, 0.14 * s, 0, 6.8 * s, 1.5 * s),
    makeBox(4.2 * s, 2.5 * s, 0.14 * s, 0, 9.7 * s, 1.45 * s),
    makeBox(4.6 * s, 3.0 * s, 0.14 * s, 0, 6.6 * s, -3.1 * s),
  ];
  const sailGeo = mergeSimpleGeometries(sailParts, true);
  ownedGeos.push(sailGeo);
  g.add(new THREE.Mesh(sailGeo, sailCanvasMat));

  return g;
}

function createWakeFoamTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const h = size * 0.5;
    const grad = ctx.createRadialGradient(h, h, 2, h, h, h - 1);
    grad.addColorStop(0.0, 'rgba(255, 255, 255, 0.92)');
    grad.addColorStop(0.45, 'rgba(224, 245, 255, 0.58)');
    grad.addColorStop(1.0, 'rgba(186, 230, 253, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return tex;
}

/**
 * PHASE 6-BAYSIDE2: 東京湾観光クルーズ船（pirate_ship.glb）＆沖合すれ違いタグボート（tow_boat_lite.glb）。
 * - 竹芝エリア初回進入時に遅延ロードし、元の街滞在中は通信・VRAM・更新コスト完全ゼロ。
 * - 白波航跡パーティクル（1 DC Points）・夕方/夜間デッキランタン＆1ライト・穏やかな波揺れ・
 *   読込失敗時のフォールバック船を 1 モジュールへ統合する。
 */
export function createTakeshibaCruiseBoats(
  parent: THREE.Object3D,
): TakeshibaCruiseBoatsHandle {
  const group = new THREE.Group();
  group.name = 'TakeshibaCruiseBoatsRoot';
  parent.add(group);

  const ownedGeos: THREE.BufferGeometry[] = [];
  const ownedMats: THREE.Material[] = [];
  const ownedTexs: THREE.Texture[] = [];
  const loadedGlbTrees: THREE.Object3D[] = [];

  // 停泊基準位置（桟橋先端 -7.0, -68.5, yaw = -PI/2）
  const dockSpec = TAKESHIBA_BOATS[0];
  const dockX = dockSpec ? dockSpec.x : -7.0;
  const dockZ = dockSpec ? dockSpec.z : -68.5;
  const dockYaw = dockSpec ? dockSpec.yaw : -Math.PI * 0.5;

  // 閉ループ東京湾クルーズ航路（CatmullRomCurve3・centripetal）
  const curvePts = TAKESHIBA_CRUISE_ROUTE_POINTS.map(
    (p) => new THREE.Vector3(p.x, TAKESHIBA_WATER_Y, p.z),
  );
  const cruiseCurve = new THREE.CatmullRomCurve3(curvePts, true, 'centripetal', 0.5);

  // =========================================================================
  // 1. 主役 観光海賊船（pirate_ship.glb）ルート＆夜間デッキランタン
  // =========================================================================
  const heroShipRoot = new THREE.Group();
  heroShipRoot.name = 'TakeshibaHeroCruiseShip';
  heroShipRoot.position.set(dockX, TAKESHIBA_WATER_Y, dockZ);
  heroShipRoot.rotation.order = 'YXZ';
  heroShipRoot.rotation.y = dockYaw;
  group.add(heroShipRoot);

  const heroModelSlot = new THREE.Group();
  heroModelSlot.name = 'HeroShipModelSlot';
  heroShipRoot.add(heroModelSlot);

  // 遅延ロード完了前・読込失敗時でも機能する軽量フォールバック帆船
  let heroFallbackGroup: THREE.Group | null = createFallbackCruiseShip(
    HERO_SHIP_TARGET_LENGTH_M,
    ownedGeos,
    ownedMats,
  );
  heroModelSlot.add(heroFallbackGroup);

  // 夕方〜夜間に灯る暖かいデッキランタン（4灯統合 1 DC ＋ 軽量デッキ PointLight 1基）
  const lanternBulbMat = new THREE.MeshStandardMaterial({
    color: 0xfff3d1,
    emissive: 0x000000,
    emissiveIntensity: 0,
    roughness: 0.25,
    metalness: 0.05,
  });
  ownedMats.push(lanternBulbMat);

  const lanternPositions: ReadonlyArray<readonly [number, number, number]> = [
    [0, 3.65, 6.9],
    [-2.45, 3.25, 1.4],
    [2.45, 3.25, 1.4],
    [0, 4.45, -6.8],
  ];
  const lanternSphereParts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < lanternPositions.length; i += 1) {
    const [lx, ly, lz] = lanternPositions[i];
    const sg = new THREE.SphereGeometry(0.26, 8, 6);
    sg.translate(lx, ly, lz);
    lanternSphereParts.push(sg);
  }
  const lanternGeo = mergeSimpleGeometries(lanternSphereParts, true);
  ownedGeos.push(lanternGeo);
  const heroLanternMesh = new THREE.Mesh(lanternGeo, lanternBulbMat);
  heroLanternMesh.name = 'HeroShipDeckLanterns';
  heroLanternMesh.castShadow = false;
  heroShipRoot.add(heroLanternMesh);

  const heroDeckLight = new THREE.PointLight(0xffb454, 0, 24, 1.5);
  heroDeckLight.position.set(0, 4.9, 1.2);
  heroDeckLight.castShadow = false;
  heroDeckLight.visible = false;
  heroShipRoot.add(heroDeckLight);

  // =========================================================================
  // 2. 沖合すれ違いタグボート（tow_boat_lite.glb）
  // =========================================================================
  const passingOrbit = TAKESHIBA_PASSING_BOAT_ORBIT;
  const passingBoatRoot = new THREE.Group();
  passingBoatRoot.name = 'TakeshibaPassingTowBoat';
  passingBoatRoot.rotation.order = 'YXZ';
  group.add(passingBoatRoot);

  const passingModelSlot = new THREE.Group();
  passingModelSlot.name = 'PassingBoatModelSlot';
  passingBoatRoot.add(passingModelSlot);

  let passingFallbackGroup: THREE.Group | null = createFallbackCruiseShip(
    PASSING_BOAT_TARGET_LENGTH_M * 0.85,
    ownedGeos,
    ownedMats,
  );
  passingModelSlot.add(passingFallbackGroup);

  const passingLanternParts: THREE.BufferGeometry[] = [];
  for (const [lx, ly, lz] of [
    [0, 3.8, 1.2],
    [0, 2.3, -3.4],
  ] as const) {
    const sg = new THREE.SphereGeometry(0.2, 7, 5);
    sg.translate(lx, ly, lz);
    passingLanternParts.push(sg);
  }
  const passingLanternGeo = mergeSimpleGeometries(passingLanternParts, true);
  ownedGeos.push(passingLanternGeo);
  const passingLanternMesh = new THREE.Mesh(passingLanternGeo, lanternBulbMat);
  passingLanternMesh.castShadow = false;
  passingBoatRoot.add(passingLanternMesh);

  // =========================================================================
  // 3. 軽量 白波（航跡）パーティクル（1 DC THREE.Points・毎フレーム新規確保ゼロ）
  // =========================================================================
  const wakeTex = createWakeFoamTexture();
  ownedTexs.push(wakeTex);
  const wakePositions = new Float32Array(WAKE_TOTAL_PARTICLES * 3);
  const wakeColors = new Float32Array(WAKE_TOTAL_PARTICLES * 3);
  const wakeVelX = new Float32Array(WAKE_TOTAL_PARTICLES);
  const wakeVelZ = new Float32Array(WAKE_TOTAL_PARTICLES);
  const wakeAge = new Float32Array(WAKE_TOTAL_PARTICLES);
  for (let i = 0; i < WAKE_TOTAL_PARTICLES; i += 1) {
    wakeAge[i] = WAKE_LIFETIME_SEC + 1;
    wakePositions[i * 3 + 1] = TAKESHIBA_WATER_Y - 10;
  }

  const wakeGeo = new THREE.BufferGeometry();
  const wakePosAttr = new THREE.BufferAttribute(wakePositions, 3);
  wakePosAttr.setUsage(THREE.DynamicDrawUsage);
  const wakeColAttr = new THREE.BufferAttribute(wakeColors, 3);
  wakeColAttr.setUsage(THREE.DynamicDrawUsage);
  wakeGeo.setAttribute('position', wakePosAttr);
  wakeGeo.setAttribute('color', wakeColAttr);
  ownedGeos.push(wakeGeo);

  const wakeMat = new THREE.PointsMaterial({
    map: wakeTex,
    size: 2.35,
    sizeAttenuation: true,
    vertexColors: true,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
  });
  ownedMats.push(wakeMat);

  const wakePoints = new THREE.Points(wakeGeo, wakeMat);
  wakePoints.name = 'TakeshibaShipWakeParticles';
  wakePoints.frustumCulled = false;
  group.add(wakePoints);

  let heroWakeCursor = 0;
  let heroWakeAccum = 0;
  let passingWakeCursor = WAKE_HERO_SLOTS;
  let passingWakeAccum = 0;

  const spawnWakeParticle = (
    slot: number,
    wx: number,
    wz: number,
    vx: number,
    vz: number,
  ): void => {
    wakePositions[slot * 3] = wx;
    wakePositions[slot * 3 + 1] = TAKESHIBA_WATER_Y + 0.08;
    wakePositions[slot * 3 + 2] = wz;
    wakeVelX[slot] = vx;
    wakeVelZ[slot] = vz;
    wakeAge[slot] = 0;
    wakeColors[slot * 3] = 0.94;
    wakeColors[slot * 3 + 1] = 0.98;
    wakeColors[slot * 3 + 2] = 1.0;
  };

  // =========================================================================
  // 4. GLB 遅延ロード（竹芝初回進入時のみ実行・無加工 GLB 読込＋フォールバック対応）
  // =========================================================================
  let loadStarted = false;
  let isDisposed = false;
  let heroGlbLoaded = false;

  const attachHeroModel = (
    rawScene: THREE.Object3D,
    kind: 'pirate' | 'tow_boat',
    targetLength: number,
    bowYawOffset: number,
    draftRatio: number,
  ): void => {
    if (isDisposed) {
      disposeObjectTree(rawScene);
      return;
    }
    sanitizeShipMaterials(rawScene, kind);
    const normalized = normalizeShipModelToGroup(
      rawScene,
      targetLength,
      bowYawOffset,
      draftRatio,
    );
    if (heroFallbackGroup) {
      heroFallbackGroup.removeFromParent();
      heroFallbackGroup = null;
    }
    heroModelSlot.add(normalized);
    loadedGlbTrees.push(normalized);
    heroGlbLoaded = true;
  };

  const loadTowBoatAsHeroFallback = (): void => {
    if (isDisposed || heroGlbLoaded) return;
    const loader = getGltfLoader();
    const towUrl = resolvePublicAssetUrl('assets/bayside/tow_boat_lite.glb');
    loader.load(
      towUrl,
      (gltf) => {
        attachHeroModel(
          gltf.scene,
          'tow_boat',
          HERO_FALLBACK_TOW_LENGTH_M,
          0,
          0.145,
        );
      },
      undefined,
      (err) => {
        console.warn('[TakeshibaCruiseBoats] Fallback tow_boat load failed:', err);
      },
    );
  };

  const ensureModelsLoaded = (): void => {
    if (loadStarted || isDisposed) return;
    loadStarted = true;

    const loader = getGltfLoader();
    const pirateUrl = resolvePublicAssetUrl('assets/bayside/pirate_ship.glb');
    const towUrl = resolvePublicAssetUrl('assets/bayside/tow_boat_lite.glb');

    // 主役：pirate_ship.glb（実測船首は -Z のため bowYawOffset = Math.PI で +Z 進行方向へ整合）
    loader.load(
      pirateUrl,
      (gltf) => {
        attachHeroModel(
          gltf.scene,
          'pirate',
          HERO_SHIP_TARGET_LENGTH_M,
          Math.PI,
          0.125,
        );
      },
      undefined,
      (err) => {
        console.warn(
          '[TakeshibaCruiseBoats] pirate_ship.glb failed, switching to tow_boat_lite.glb:',
          err,
        );
        loadTowBoatAsHeroFallback();
      },
    );

    // すれ違い船：tow_boat_lite.glb（実測船首は +Z のため bowYawOffset = 0）
    loader.load(
      towUrl,
      (gltf) => {
        if (isDisposed) {
          disposeObjectTree(gltf.scene);
          return;
        }
        sanitizeShipMaterials(gltf.scene, 'tow_boat');
        const normalized = normalizeShipModelToGroup(
          gltf.scene,
          PASSING_BOAT_TARGET_LENGTH_M,
          0,
          0.145,
        );
        if (passingFallbackGroup) {
          passingFallbackGroup.removeFromParent();
          passingFallbackGroup = null;
        }
        passingModelSlot.add(normalized);
        loadedGlbTrees.push(normalized);
      },
      undefined,
      (err) => {
        console.warn('[TakeshibaCruiseBoats] tow_boat_lite.glb load failed:', err);
      },
    );
  };

  // =========================================================================
  // 5. 航行・波揺れ・すれ違い船・航跡パーティクル更新（毎フレーム新規確保ゼロ）
  // =========================================================================
  let elapsedSec = 0;
  let passingAngle = 0.65;
  let currentHeroYaw = dockYaw;
  let currentHeroPitch = 0;
  let currentHeroRoll = 0;
  let currentNightFactor = 0;

  const updatePassingBoat = (safeDt: number): void => {
    passingAngle =
      (passingAngle + passingOrbit.angularSpeedRadSec * safeDt) % (Math.PI * 2);
    const px = passingOrbit.centerX + Math.cos(passingAngle) * passingOrbit.radiusX;
    const pz = passingOrbit.centerZ + Math.sin(passingAngle) * passingOrbit.radiusZ;
    const tx = -Math.sin(passingAngle) * passingOrbit.radiusX;
    const tz = Math.cos(passingAngle) * passingOrbit.radiusZ;
    const pyaw = Math.atan2(tx, tz);

    const wavePh = elapsedSec * 1.35 + 1.4;
    passingBoatRoot.position.set(
      px,
      TAKESHIBA_WATER_Y + Math.sin(wavePh) * 0.11,
      pz,
    );
    passingBoatRoot.rotation.y = pyaw;
    passingBoatRoot.rotation.x = Math.cos(wavePh * 0.72) * 0.018;
    passingBoatRoot.rotation.z = Math.sin(wavePh * 0.9) * 0.032;

    passingWakeAccum += safeDt;
    if (passingWakeAccum >= 0.16) {
      passingWakeAccum = 0;
      const sinY = Math.sin(pyaw);
      const cosY = Math.cos(pyaw);
      const sternX = px - sinY * 5.6;
      const sternZ = pz - cosY * 5.6;
      const sideSign = passingWakeCursor % 2 === 0 ? 1 : -1;
      spawnWakeParticle(
        passingWakeCursor,
        sternX + cosY * sideSign * 0.9,
        sternZ - sinY * sideSign * 0.9,
        cosY * sideSign * 0.35,
        -sinY * sideSign * 0.35,
      );
      passingWakeCursor += 1;
      if (passingWakeCursor >= WAKE_TOTAL_PARTICLES) {
        passingWakeCursor = WAKE_HERO_SLOTS;
      }
    }
  };

  // 初期位置を 1 回確定しておく
  updatePassingBoat(0);

  const resetToDock = (): void => {
    currentHeroYaw = dockYaw;
    currentHeroPitch = 0;
    currentHeroRoll = 0;
    heroShipRoot.position.set(dockX, TAKESHIBA_WATER_Y, dockZ);
    heroShipRoot.rotation.set(0, dockYaw, 0);
    // ヒーロー船の航跡を静かにクリア
    for (let i = 0; i < WAKE_HERO_SLOTS; i += 1) {
      wakeAge[i] = WAKE_LIFETIME_SEC + 1;
      wakePositions[i * 3 + 1] = TAKESHIBA_WATER_Y - 10;
    }
    wakePosAttr.needsUpdate = true;
  };

  let currentCruiseSpeed01 = 0;

  const update = (
    dt: number,
    isCruising: boolean,
    cruiseProgress01: number,
    oceanTimeSec?: number,
  ): void => {
    const safeDt = Math.min(0.05, Math.max(0, dt));
    elapsedSec += safeDt;
    const waveTime = oceanTimeSec !== undefined ? oceanTimeSec : elapsedSec;

    // 1. 主役 観光海賊船の移動・波リズム連動ピッチ＆ロール揺れ・船首波＆船尾航跡生成
    if (isCruising) {
      const u = easeCruiseProgress(cruiseProgress01);
      const uNext = (u + 0.008) % 1;
      cruiseCurve.getPointAt(u, _curvePosA);
      cruiseCurve.getPointAt(uNext, _curvePosB);

      const dx = _curvePosB.x - _curvePosA.x;
      const dz = _curvePosB.z - _curvePosA.z;
      const targetYaw =
        dx * dx + dz * dz > 1e-6 ? Math.atan2(dx, dz) : currentHeroYaw;
      const yawDiff = normalizeAngle(targetYaw - currentHeroYaw);
      currentHeroYaw = lerpAngle(currentHeroYaw, targetYaw, Math.min(1, safeDt * 5.2));

      // 出航加速 (0..0.09) → 巡航 (1.0) → 着岸減速 (0.90..1.0)
      const departRamp = Math.min(1, cruiseProgress01 / 0.09);
      const dockRamp = Math.min(1, Math.max(0, (1 - cruiseProgress01) / 0.1));
      const targetSpeed01 = Math.max(0.18, Math.min(departRamp, dockRamp));
      currentCruiseSpeed01 +=
        (targetSpeed01 - currentCruiseSpeed01) * Math.min(1, safeDt * 4.5);

      const sinY = Math.sin(currentHeroYaw);
      const cosY = Math.cos(currentHeroYaw);
      // 船首・船尾・右舷・左舷の4点で実海面波高をサンプリングし、優しいピッチ/ロール揺れを算出
      const hCenter = sampleTakeshibaOceanWaveOffset(
        _curvePosA.x,
        _curvePosA.z,
        waveTime,
      );
      const hBow = sampleTakeshibaOceanWaveOffset(
        _curvePosA.x + sinY * 8.0,
        _curvePosA.z + cosY * 8.0,
        waveTime,
      );
      const hStern = sampleTakeshibaOceanWaveOffset(
        _curvePosA.x - sinY * 8.0,
        _curvePosA.z - cosY * 8.0,
        waveTime,
      );
      const hRight = sampleTakeshibaOceanWaveOffset(
        _curvePosA.x + cosY * 3.2,
        _curvePosA.z - sinY * 3.2,
        waveTime,
      );
      const hLeft = sampleTakeshibaOceanWaveOffset(
        _curvePosA.x - cosY * 3.2,
        _curvePosA.z + sinY * 3.2,
        waveTime,
      );

      // 3D酔い防止のためピッチ ±0.028 rad・ロール ±0.042 rad に控えめ制限し、着岸時は静かに水平へ収束
      const rockScale = 0.42 + 0.58 * currentCruiseSpeed01;
      const rawPitch = Math.max(-0.028, Math.min(0.028, -(hBow - hStern) * 0.095));
      const turnBank = Math.max(-0.032, Math.min(0.032, -yawDiff * 0.24));
      const rawRoll =
        Math.max(-0.032, Math.min(0.032, (hRight - hLeft) * 0.115)) + turnBank;
      const targetPitch = rawPitch * rockScale;
      const targetRoll = rawRoll * rockScale;

      const damp = Math.min(1, safeDt * 5.0);
      currentHeroPitch += (targetPitch - currentHeroPitch) * damp;
      currentHeroRoll += (targetRoll - currentHeroRoll) * damp;

      heroShipRoot.position.set(
        _curvePosA.x,
        TAKESHIBA_WATER_Y + hCenter * 0.85,
        _curvePosA.z,
      );
      heroShipRoot.rotation.set(currentHeroPitch, currentHeroYaw, currentHeroRoll);

      // 航行中の船首波（V字白波）＆船尾の泡航跡を速度連動で発生
      heroWakeAccum += safeDt * (0.45 + currentCruiseSpeed01 * 0.85);
      if (heroWakeAccum >= 0.048) {
        heroWakeAccum = 0;
        const sideSign = heroWakeCursor % 2 === 0 ? 1 : -1;
        // 船尾泡ウェイク
        const sternDist = 8.4 + (heroWakeCursor % 3) * 0.55;
        const sternSide = sideSign * (1.45 + ((heroWakeCursor >> 1) % 3) * 0.52);
        _sternWorld.set(
          _curvePosA.x - sinY * sternDist + cosY * sternSide,
          TAKESHIBA_WATER_Y + 0.09,
          _curvePosA.z - cosY * sternDist - sinY * sternSide,
        );
        spawnWakeParticle(
          heroWakeCursor,
          _sternWorld.x,
          _sternWorld.z,
          cosY * sideSign * (0.95 * currentCruiseSpeed01) - sinY * 0.45,
          -sinY * sideSign * (0.95 * currentCruiseSpeed01) - cosY * 0.45,
        );
        heroWakeCursor = (heroWakeCursor + 1) % WAKE_HERO_SLOTS;

        // 船首波（左右の船首ショルダーから外側後方へ開く V 字白波）
        if (currentCruiseSpeed01 > 0.32) {
          const bowDist = 7.4;
          const bowSide = sideSign * 2.15;
          spawnWakeParticle(
            heroWakeCursor,
            _curvePosA.x + sinY * bowDist + cosY * bowSide,
            _curvePosA.z + cosY * bowDist - sinY * bowSide,
            cosY * sideSign * (1.55 * currentCruiseSpeed01) - sinY * 0.7,
            -sinY * sideSign * (1.55 * currentCruiseSpeed01) - cosY * 0.7,
          );
          heroWakeCursor = (heroWakeCursor + 1) % WAKE_HERO_SLOTS;
        }
      }
    } else {
      // 桟橋係留中は水平へ穏やかに収束しつつ海面の静かな上下のみ反映
      currentCruiseSpeed01 = 0;
      const hDock = sampleTakeshibaOceanWaveOffset(dockX, dockZ, waveTime);
      const damp = Math.min(1, safeDt * 3.5);
      currentHeroYaw = dockYaw;
      currentHeroPitch += (Math.cos(waveTime * 0.75) * 0.006 - currentHeroPitch) * damp;
      currentHeroRoll += (Math.sin(waveTime * 0.92 + 0.4) * 0.011 - currentHeroRoll) * damp;
      heroShipRoot.position.set(
        dockX,
        TAKESHIBA_WATER_Y + hDock * 0.65,
        dockZ,
      );
      heroShipRoot.rotation.set(currentHeroPitch, currentHeroYaw, currentHeroRoll);
    }

    // 2. 沖合すれ違いタグボート更新
    updatePassingBoat(safeDt);

    // 3. 白波パーティクル寿命・広がり・減衰更新（ゼロアロケーション）
    let anyActive = false;
    const nightTint = 1 - currentNightFactor * 0.34;
    for (let i = 0; i < WAKE_TOTAL_PARTICLES; i += 1) {
      if (wakeAge[i] > WAKE_LIFETIME_SEC) continue;
      wakeAge[i] += safeDt;
      if (wakeAge[i] > WAKE_LIFETIME_SEC) {
        wakePositions[i * 3 + 1] = TAKESHIBA_WATER_Y - 10;
        continue;
      }
      anyActive = true;
      const life01 = 1 - wakeAge[i] / WAKE_LIFETIME_SEC;
      wakePositions[i * 3] += wakeVelX[i] * safeDt;
      wakePositions[i * 3 + 2] += wakeVelZ[i] * safeDt;
      wakeVelX[i] *= 0.985;
      wakeVelZ[i] *= 0.985;
      const fade = life01 * life01 * nightTint;
      wakeColors[i * 3] = 0.88 * fade;
      wakeColors[i * 3 + 1] = 0.96 * fade;
      wakeColors[i * 3 + 2] = 1.0 * fade;
    }
    wakePoints.visible = anyActive;
    if (anyActive) {
      wakePosAttr.needsUpdate = true;
      wakeColAttr.needsUpdate = true;
    }
  };

  const setNightFactor = (factor: number): void => {
    currentNightFactor = Math.max(0, Math.min(1, factor));
    // 夕方〜夜間にデッキランタンを暖かく点灯
    const glow = Math.max(0, (currentNightFactor - 0.12) / 0.88);
    if (glow > 0.01) {
      lanternBulbMat.emissive.copy(_warmLanternColor);
      lanternBulbMat.emissiveIntensity = 0.35 + glow * 2.1;
      heroDeckLight.visible = true;
      heroDeckLight.intensity = glow * 5.2;
    } else {
      lanternBulbMat.emissive.copy(_unlitBlack);
      lanternBulbMat.emissiveIntensity = 0;
      heroDeckLight.visible = false;
      heroDeckLight.intensity = 0;
    }
  };

  const getHeroShipPose = (outPos: THREE.Vector3): number => {
    outPos.copy(heroShipRoot.position);
    return currentHeroYaw;
  };

  const computeCruiseCamera = (
    mode: CruiseCameraMode,
    lookYawOffset: number,
    lookPitchOffset: number,
    overviewDist: number,
    outPos: THREE.Vector3,
    outLookAt: THREE.Vector3,
  ): void => {
    heroShipRoot.updateMatrixWorld(true);
    if (mode === 'deck') {
      // ① デッキ目線：帆と干渉しない船首右舷展望デッキ上（local (+2.1, 3.65, +6.3)）から周囲360°を見渡す
      _localCamPos.set(2.1, 3.65, 6.3);
      outPos.copy(_localCamPos).applyMatrix4(heroShipRoot.matrixWorld);

      const clampedPitch = Math.max(-0.42, Math.min(0.62, lookPitchOffset));
      const worldYaw = currentHeroYaw + lookYawOffset;
      const cosP = Math.cos(clampedPitch);
      _worldCamDir.set(
        Math.sin(worldYaw) * cosP,
        Math.sin(clampedPitch) + currentHeroPitch * 0.45,
        Math.cos(worldYaw) * cosP,
      );
      outLookAt.copy(outPos).addScaledVector(_worldCamDir, 24.0);
      return;
    }

    // ② ふね全体ビュー：海賊船が東京湾を進む姿を追う三人称オービットビュー
    _worldShipCenter
      .set(0, 3.6, 0.4)
      .applyMatrix4(heroShipRoot.matrixWorld);
    const clampedDist = Math.max(15.0, Math.min(34.0, overviewDist));
    const orbitYaw = currentHeroYaw + Math.PI + 0.36 + lookYawOffset;
    const orbitPitch = Math.max(0.14, Math.min(0.76, 0.34 + lookPitchOffset));
    const horizDist = Math.cos(orbitPitch) * clampedDist;
    outPos.set(
      _worldShipCenter.x + Math.sin(orbitYaw) * horizDist,
      Math.max(
        TAKESHIBA_WATER_Y + 2.4,
        _worldShipCenter.y + Math.sin(orbitPitch) * clampedDist,
      ),
      _worldShipCenter.z + Math.cos(orbitYaw) * horizDist,
    );
    outLookAt.copy(_worldShipCenter);
  };

  setNightFactor(0);

  return {
    group,
    ensureModelsLoaded,
    update,
    setNightFactor,
    resetToDock,
    getHeroShipPose,
    getCruiseSpeed01: () => currentCruiseSpeed01,
    computeCruiseCamera,
    dispose: () => {
      isDisposed = true;
      for (let i = 0; i < loadedGlbTrees.length; i += 1) {
        disposeObjectTree(loadedGlbTrees[i]);
        loadedGlbTrees[i].removeFromParent();
      }
      loadedGlbTrees.length = 0;
      for (let i = 0; i < ownedGeos.length; i += 1) ownedGeos[i].dispose();
      for (let i = 0; i < ownedMats.length; i += 1) ownedMats[i].dispose();
      for (let i = 0; i < ownedTexs.length; i += 1) ownedTexs[i].dispose();
      group.removeFromParent();
    },
  };
}
