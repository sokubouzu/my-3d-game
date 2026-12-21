import * as THREE from 'three';
import {
  ISLAND_TREASURE_CATALOG,
  type IslandTreasureDef,
} from '../gameplay/islandTreasureLogic';
import type { CollisionWorld } from './collisionWorld';
import { applySharedMetalPbr } from './infraGeometry';
import {
  ISLAND_BENCH_PLACEMENTS,
  ISLAND_BINOCULARS_SPEC,
  sampleIslandGroundY,
} from './islandAreaConfig';
import type { IslandTextureBundle } from './islandTextures';
import { PlacementRegistry } from './placementHelper';
import type { SharedPbrTexturePack } from './sharedPbrTextures';

export interface IslandPlayPropsHandle {
  readonly group: THREE.Group;
  readonly update: (dt: number) => void;
  readonly setDiscoveredTreasureIds: (ids: readonly string[]) => void;
  readonly triggerTreasureDiscoveryEffect: (treasureId: string) => void;
  readonly setTreasureSparkleTarget: (treasureId: string | null) => void;
  readonly setBinocularsHeadAim: (yawRad: number, pitchRad: number) => void;
  readonly setBinocularsVisible: (visible: boolean) => void;
  readonly dispose: () => void;
}

interface TreasureVisualEntry {
  readonly def: IslandTreasureDef;
  readonly anchorPos: THREE.Vector3;
  readonly glowMesh: THREE.Mesh;
  readonly glowMat: THREE.MeshBasicMaterial;
  readonly lidPivot?: THREE.Object3D;
  discovered: boolean;
  openProgress: number;
}

const SPARKLE_COUNT = 28;

function createSparkleStarTexture(): THREE.CanvasTexture {
  const size = 64;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, size, size);
    const g = ctx.createRadialGradient(32, 32, 1, 32, 32, 29);
    g.addColorStop(0.0, 'rgba(255, 255, 240, 1.0)');
    g.addColorStop(0.32, 'rgba(255, 224, 102, 0.9)');
    g.addColorStop(0.7, 'rgba(250, 204, 21, 0.25)');
    g.addColorStop(1.0, 'rgba(250, 204, 21, 0.0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(32, 32, 29, 0, Math.PI * 2);
    ctx.fill();
    // 十字のきらめき芯
    ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.fillRect(30, 8, 4, 48);
    ctx.fillRect(8, 30, 48, 4);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createCompassDialTexture(): THREE.CanvasTexture {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#f8f0dc';
    ctx.beginPath();
    ctx.arc(64, 64, 60, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#6b4f26';
    ctx.lineWidth = 4;
    ctx.stroke();

    // 方位目盛り
    for (let i = 0; i < 16; i += 1) {
      const a = (i / 16) * Math.PI * 2;
      const inner = i % 4 === 0 ? 38 : i % 2 === 0 ? 46 : 51;
      ctx.beginPath();
      ctx.moveTo(64 + Math.cos(a) * inner, 64 + Math.sin(a) * inner);
      ctx.lineTo(64 + Math.cos(a) * 56, 64 + Math.sin(a) * 56);
      ctx.strokeStyle = i % 4 === 0 ? '#7c2d12' : '#4b5563';
      ctx.lineWidth = i % 4 === 0 ? 3 : 1.5;
      ctx.stroke();
    }

    // 方位の星
    ctx.fillStyle = '#b91c1c';
    ctx.beginPath();
    ctx.moveTo(64, 20);
    ctx.lineTo(72, 64);
    ctx.lineTo(56, 64);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#1f2937';
    ctx.beginPath();
    ctx.moveTo(64, 108);
    ctx.lineTo(72, 64);
    ctx.lineTo(56, 64);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#d97706';
    ctx.beginPath();
    ctx.arc(64, 64, 6, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createTreasureAuraRingTexture(): THREE.CanvasTexture {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, size, size);
    const g = ctx.createRadialGradient(64, 64, 18, 64, 64, 62);
    g.addColorStop(0.0, 'rgba(255, 241, 150, 0.05)');
    g.addColorStop(0.58, 'rgba(255, 212, 71, 0.55)');
    g.addColorStop(0.76, 'rgba(255, 248, 196, 0.85)');
    g.addColorStop(0.92, 'rgba(250, 204, 21, 0.18)');
    g.addColorStop(1.0, 'rgba(250, 204, 21, 0.0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(64, 64, 62, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * PHASE 6-ISLAND1b: しおかぜじまの遊びオブジェクト一式を placementHelper.ts 経由で接地＆コライダー登録する。
 * - たからもの全8種（7種の立体 PBR 造形＋既存 tresure_chest.glb 上のオーラ演出）
 * - 近接・発見お祝い用きらめきパーティクル（Points 1 DC・通常時非表示・毎フレーム GC 0）
 * - しおかぜ灯台 展望デッキの観光用双眼鏡（PBR 立体金属構成・首振り連動）
 * - 島内木製ベンチ 3 基（ビーチチェア 8 脚とあわせ全 11 席着座対応）
 */
export function buildIslandPlayProps(
  parent: THREE.Group,
  collisionWorld: CollisionWorld,
  texBundle: IslandTextureBundle,
  sharedPbr: SharedPbrTexturePack | undefined,
): IslandPlayPropsHandle {
  const group = new THREE.Group();
  group.name = 'IslandPlayProps';
  parent.add(group);

  const placementRegistry = new PlacementRegistry(collisionWorld);
  const trackedGeos: THREE.BufferGeometry[] = [];
  const trackedMats: THREE.Material[] = [];
  const trackedTexs: THREE.Texture[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    trackedGeos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    trackedMats.push(m);
    return m;
  };
  const trackTex = <T extends THREE.Texture>(t: T): T => {
    trackedTexs.push(t);
    return t;
  };

  const addMesh = (
    target: THREE.Object3D,
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    x = 0,
    y = 0,
    z = 0,
    rx = 0,
    ry = 0,
    rz = 0,
  ): THREE.Mesh => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    m.castShadow = false;
    m.receiveShadow = true;
    target.add(m);
    return m;
  };

  // --- 共有 PBR マテリアル群（全テクスチャ付き・ベタ塗りゼロ・castShadow=false） ---
  const sandMoundMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: texBundle.coralSand.map,
      normalMap: texBundle.coralSand.normalMap,
      roughnessMap: sharedPbr?.groundSurfaceRoughnessMap ?? null,
      roughness: 0.92,
      metalness: 0.0,
      envMapIntensity: 0.72,
    }),
  );
  const woodMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: texBundle.weatheredWood.map,
      normalMap: texBundle.weatheredWood.normalMap,
      roughnessMap: sharedPbr?.groundSurfaceRoughnessMap ?? null,
      roughness: 0.85,
      metalness: 0.0,
      envMapIntensity: 0.76,
    }),
  );
  const darkWoodMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: texBundle.weatheredWood.map,
      normalMap: texBundle.weatheredWood.normalMap,
      color: 0x6f5139,
      roughness: 0.88,
      metalness: 0.0,
      envMapIntensity: 0.72,
    }),
  );
  const stoneMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: texBundle.dressedStone.map,
      normalMap: texBundle.dressedStone.normalMap,
      roughnessMap: sharedPbr?.groundSurfaceRoughnessMap ?? null,
      roughness: 0.88,
      metalness: 0.0,
      envMapIntensity: 0.76,
    }),
  );
  const brassMat = trackMat(
    applySharedMetalPbr(
      new THREE.MeshStandardMaterial({
        color: 0xd4a448,
        normalMap: sharedPbr?.galvanizedMetalNormalMap ?? null,
        roughnessMap: sharedPbr?.galvanizedMetalRoughnessMap ?? null,
        roughness: 0.28,
        metalness: 0.82,
        envMapIntensity: 0.92,
      }),
      sharedPbr,
    ),
  );
  const goldMat = trackMat(
    applySharedMetalPbr(
      new THREE.MeshStandardMaterial({
        color: 0xfacc15,
        normalMap: sharedPbr?.galvanizedMetalNormalMap ?? null,
        roughnessMap: sharedPbr?.galvanizedMetalRoughnessMap ?? null,
        emissive: 0x92400e,
        emissiveIntensity: 0.22,
        roughness: 0.22,
        metalness: 0.86,
        envMapIntensity: 0.95,
      }),
      sharedPbr,
    ),
  );
  const ironMat = trackMat(
    applySharedMetalPbr(
      new THREE.MeshStandardMaterial({
        color: 0x2c3440,
        normalMap: sharedPbr?.galvanizedMetalNormalMap ?? null,
        roughnessMap: sharedPbr?.galvanizedMetalRoughnessMap ?? null,
        roughness: 0.44,
        metalness: 0.68,
        envMapIntensity: 0.86,
      }),
      sharedPbr,
    ),
  );
  const scopeBodyMat = trackMat(
    applySharedMetalPbr(
      new THREE.MeshStandardMaterial({
        color: 0x3b4858,
        normalMap: sharedPbr?.galvanizedMetalNormalMap ?? null,
        roughnessMap: sharedPbr?.galvanizedMetalRoughnessMap ?? null,
        roughness: 0.36,
        metalness: 0.72,
        envMapIntensity: 0.9,
      }),
      sharedPbr,
    ),
  );
  const ropeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xc2a878,
      normalMap: texBundle.coralSand.normalMap,
      roughness: 0.95,
      metalness: 0.0,
    }),
  );
  const conchMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfde2d2,
      normalMap: sharedPbr?.archConcreteNormalMap ?? null,
      emissive: 0x6b21a8,
      emissiveIntensity: 0.14,
      roughness: 0.32,
      metalness: 0.18,
      envMapIntensity: 0.9,
    }),
  );
  const shellOuterMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd6d3d1,
      normalMap: texBundle.dressedStone.normalMap,
      roughness: 0.68,
      metalness: 0.05,
      envMapIntensity: 0.8,
      side: THREE.DoubleSide,
    }),
  );
  const pearlMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfff8f0,
      emissive: 0xfef3c7,
      emissiveIntensity: 0.52,
      roughness: 0.14,
      metalness: 0.25,
      envMapIntensity: 0.95,
    }),
  );
  const emeraldGlassMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x34d399,
      emissive: 0x065f46,
      emissiveIntensity: 0.2,
      roughness: 0.14,
      metalness: 0.1,
      transparent: true,
      opacity: 0.68,
      depthWrite: false,
    }),
  );
  const seaGlassOrbMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: 0.42,
      roughness: 0.12,
      metalness: 0.1,
      transparent: true,
      opacity: 0.78,
    }),
  );
  const lensGlassMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x7dd3fc,
      emissive: 0x0369a1,
      emissiveIntensity: 0.18,
      roughness: 0.08,
      metalness: 0.35,
      transparent: true,
      opacity: 0.85,
    }),
  );
  const parchmentMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: texBundle.lighthousePlaster.map,
      normalMap: texBundle.coralSand.normalMap,
      color: 0xf3e5ab,
      roughness: 0.9,
      metalness: 0.0,
    }),
  );
  const compassDialTex = trackTex(createCompassDialTexture());
  const compassDialMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: compassDialTex,
      roughness: 0.35,
      metalness: 0.1,
    }),
  );
  const auraTex = trackTex(createTreasureAuraRingTexture());
  const auraGeo = trackGeo(new THREE.PlaneGeometry(1.65, 1.65));
  auraGeo.rotateX(-Math.PI * 0.5);
  const sandMoundGeo = trackGeo(new THREE.SphereGeometry(0.54, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.5));
  sandMoundGeo.scale(1.12, 0.38, 1.0);
  const pebbleGeo = trackGeo(new THREE.DodecahedronGeometry(0.11, 0));

  // --- 1. 全8種のたからもの 3D 配置（placementHelper.ts 9点最小高さ接地＋コライダー必須） ---
  const treasureEntries: TreasureVisualEntry[] = [];
  const treasureMap = new Map<string, TreasureVisualEntry>();

  const buildTreasureMeshGroup = (def: IslandTreasureDef): {
    root: THREE.Group;
    lidPivot?: THREE.Object3D;
    localGlowY: number;
    glowScale: number;
  } => {
    const g = new THREE.Group();
    g.name = `IslandTreasure_${def.id}`;
    let lidPivot: THREE.Object3D | undefined;
    let localGlowY = 0.09;
    let glowScale = 0.95;

    if (def.visualKind === 'king_chest') {
      // 既存の tresure_chest.glb 上に光るリングオーラのみを追加（二重描画＆二重コライダー回避）
      localGlowY = 0.72;
      glowScale = 1.75;
      return { root: g, localGlowY, glowScale };
    }

    // 共通の砂山ベース＋小石アクセント
    addMesh(g, sandMoundGeo, sandMoundMat, 0, -0.02, 0);
    addMesh(g, pebbleGeo, stoneMat, -0.34, 0.05, 0.24, 0.3, 0.8, 0.2);
    addMesh(g, pebbleGeo, stoneMat, 0.31, 0.04, -0.22, 0.1, 1.9, 0.4);

    if (def.visualKind === 'bottle') {
      const bottle = new THREE.Group();
      bottle.position.set(0, 0.24, 0);
      bottle.rotation.set(0.32, 0.4, -0.42);
      addMesh(
        bottle,
        trackGeo(new THREE.CylinderGeometry(0.14, 0.15, 0.42, 14)),
        emeraldGlassMat,
        0,
        0,
        0,
      );
      addMesh(
        bottle,
        trackGeo(new THREE.SphereGeometry(0.14, 14, 10)),
        emeraldGlassMat,
        0,
        0.21,
        0,
      );
      addMesh(
        bottle,
        trackGeo(new THREE.CylinderGeometry(0.055, 0.07, 0.16, 12)),
        emeraldGlassMat,
        0,
        0.38,
        0,
      );
      addMesh(
        bottle,
        trackGeo(new THREE.CylinderGeometry(0.052, 0.048, 0.09, 10)),
        darkWoodMat,
        0,
        0.48,
        0,
      );
      // 中の巻物地図
      addMesh(
        bottle,
        trackGeo(new THREE.CylinderGeometry(0.048, 0.048, 0.28, 10)),
        parchmentMat,
        0.01,
        0.01,
        0,
        0.1,
        0,
        0.08,
      );
      addMesh(
        bottle,
        trackGeo(new THREE.TorusGeometry(0.145, 0.016, 6, 14)),
        ropeMat,
        0,
        -0.06,
        0,
        Math.PI * 0.5,
      );
      g.add(bottle);
      localGlowY = 0.08;
    } else if (def.visualKind === 'conch') {
      const shell = new THREE.Group();
      shell.position.set(0, 0.27, 0);
      shell.rotation.set(-0.25, 0.5, 0.52);
      addMesh(
        shell,
        trackGeo(new THREE.SphereGeometry(0.19, 14, 10)),
        conchMat,
        0,
        0,
        0,
      );
      addMesh(
        shell,
        trackGeo(new THREE.ConeGeometry(0.16, 0.28, 12)),
        conchMat,
        0,
        0.2,
        0,
      );
      addMesh(
        shell,
        trackGeo(new THREE.ConeGeometry(0.11, 0.2, 10)),
        conchMat,
        0,
        0.36,
        0,
      );
      addMesh(
        shell,
        trackGeo(new THREE.ConeGeometry(0.06, 0.14, 8)),
        conchMat,
        0,
        0.46,
        0,
      );
      addMesh(
        shell,
        trackGeo(new THREE.TorusGeometry(0.16, 0.032, 8, 14)),
        goldMat,
        0,
        0.06,
        0.04,
        Math.PI * 0.42,
      );
      g.add(shell);
    } else if (def.visualKind === 'pearl_clam') {
      const clam = new THREE.Group();
      clam.position.set(0, 0.17, 0);
      const lowerGeo = trackGeo(new THREE.CylinderGeometry(0.29, 0.2, 0.11, 14));
      addMesh(clam, lowerGeo, shellOuterMat, 0, 0.05, 0);
      const upperPivot = new THREE.Group();
      upperPivot.position.set(0, 0.1, -0.22);
      upperPivot.rotation.x = -0.82;
      addMesh(
        upperPivot,
        trackGeo(new THREE.CylinderGeometry(0.28, 0.21, 0.08, 14)),
        shellOuterMat,
        0,
        0.04,
        0.22,
      );
      clam.add(upperPivot);
      lidPivot = upperPivot;
      // 中に光る大粒真珠
      addMesh(
        clam,
        trackGeo(new THREE.SphereGeometry(0.115, 16, 12)),
        pearlMat,
        0,
        0.16,
        0.02,
      );
      g.add(clam);
    } else if (def.visualKind === 'gold_medal') {
      // 小木箱の隅＋上に輝く金メダル
      addMesh(g, trackGeo(new THREE.BoxGeometry(0.56, 0.24, 0.38)), woodMat, -0.02, 0.2, 0, 0.08, 0.15, -0.06);
      addMesh(g, trackGeo(new THREE.BoxGeometry(0.59, 0.05, 0.41)), brassMat, -0.02, 0.28, 0, 0.08, 0.15, -0.06);
      const medal = new THREE.Group();
      medal.position.set(0.05, 0.42, 0.02);
      medal.rotation.set(0.32, 0.2, 0.15);
      addMesh(
        medal,
        trackGeo(new THREE.CylinderGeometry(0.18, 0.18, 0.045, 18)),
        goldMat,
        0,
        0,
        0,
        Math.PI * 0.5,
      );
      addMesh(
        medal,
        trackGeo(new THREE.TorusGeometry(0.18, 0.026, 8, 18)),
        brassMat,
        0,
        0,
        0,
      );
      addMesh(
        medal,
        trackGeo(new THREE.TorusGeometry(0.045, 0.012, 6, 10)),
        brassMat,
        0,
        0.2,
        0,
      );
      g.add(medal);
      lidPivot = medal;
    } else if (def.visualKind === 'stone_tablet') {
      const tablet = new THREE.Group();
      tablet.position.set(0, 0.34, 0);
      tablet.rotation.set(-0.18, 0.18, 0.08);
      addMesh(
        tablet,
        trackGeo(new THREE.BoxGeometry(0.46, 0.62, 0.14)),
        stoneMat,
        0,
        0,
        0,
      );
      // 刻印ゴールドバンド
      addMesh(tablet, trackGeo(new THREE.BoxGeometry(0.34, 0.04, 0.16)), goldMat, 0, 0.16, 0);
      addMesh(tablet, trackGeo(new THREE.BoxGeometry(0.28, 0.04, 0.16)), goldMat, 0, 0.0, 0);
      addMesh(tablet, trackGeo(new THREE.BoxGeometry(0.32, 0.04, 0.16)), goldMat, 0, -0.16, 0);
      addMesh(
        tablet,
        trackGeo(new THREE.TorusGeometry(0.09, 0.018, 6, 12)),
        brassMat,
        0,
        0.08,
        0.08,
      );
      g.add(tablet);
    } else if (def.visualKind === 'glass_orb') {
      // 流木台座＋青いガラス浮き玉＋麻網
      addMesh(g, trackGeo(new THREE.BoxGeometry(0.48, 0.1, 0.42)), darkWoodMat, 0, 0.14, 0, 0, 0.35, 0);
      const orb = new THREE.Group();
      orb.position.set(0, 0.38, 0);
      addMesh(orb, trackGeo(new THREE.SphereGeometry(0.23, 18, 14)), seaGlassOrbMat);
      addMesh(
        orb,
        trackGeo(new THREE.TorusGeometry(0.235, 0.016, 6, 18)),
        ropeMat,
        0,
        0,
        0,
        Math.PI * 0.5,
      );
      addMesh(
        orb,
        trackGeo(new THREE.TorusGeometry(0.235, 0.016, 6, 18)),
        ropeMat,
        0,
        0,
        0,
        0,
        0.5,
      );
      addMesh(
        orb,
        trackGeo(new THREE.TorusGeometry(0.235, 0.016, 6, 18)),
        ropeMat,
        0,
        0,
        0,
        0,
        -0.5,
      );
      g.add(orb);
      localGlowY = 0.08;
    } else if (def.visualKind === 'compass') {
      addMesh(g, trackGeo(new THREE.BoxGeometry(0.5, 0.12, 0.5)), darkWoodMat, 0, 0.14, 0, 0, 0.25, 0);
      const comp = new THREE.Group();
      comp.position.set(0, 0.24, 0);
      addMesh(comp, trackGeo(new THREE.CylinderGeometry(0.22, 0.22, 0.09, 18)), brassMat);
      addMesh(
        comp,
        trackGeo(new THREE.CircleGeometry(0.185, 18)),
        compassDialMat,
        0,
        0.048,
        0,
        -Math.PI * 0.5,
      );
      const lid = new THREE.Group();
      lid.position.set(0, 0.045, -0.2);
      lid.rotation.x = -1.25;
      addMesh(
        lid,
        trackGeo(new THREE.CylinderGeometry(0.21, 0.21, 0.035, 18)),
        brassMat,
        0,
        0.01,
        0.2,
      );
      comp.add(lid);
      lidPivot = lid;
      g.add(comp);
    }

    return { root: g, lidPivot, localGlowY, glowScale };
  };

  for (let i = 0; i < ISLAND_TREASURE_CATALOG.length; i += 1) {
    const def = ISLAND_TREASURE_CATALOG[i];
    const built = buildTreasureMeshGroup(def);
    const glowMat = trackMat(
      new THREE.MeshBasicMaterial({
        map: auraTex,
        color: def.isGrandPrize ? 0xfde047 : 0x7dd3fc,
        transparent: true,
        opacity: def.isGrandPrize ? 0.65 : 0.42,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    const glowMesh = new THREE.Mesh(auraGeo, glowMat);
    glowMesh.position.set(0, built.localGlowY, 0);
    glowMesh.scale.setScalar(built.glowScale);
    built.root.add(glowMesh);

    const isKingChest = def.visualKind === 'king_chest';
    const placement = placementRegistry.placeGroundedObject({
      object: built.root,
      parent: group,
      sampleGroundY: sampleIslandGroundY,
      x: def.x,
      z: def.z,
      halfW: isKingChest ? 0.7 : 0.52,
      halfD: isKingChest ? 0.58 : 0.52,
      yawRad: def.yaw,
      grounding: {
        embedDepth: isKingChest ? 0 : 0.04,
      },
      collider: isKingChest
        ? {
            kind: 'none',
            reason: '既存の tresure_chest.glb と石台座コライダーを共有するオーラ演出',
          }
        : {
            kind: 'cylinder',
            id: `island_treasure_spot_${def.id}`,
            radius: 0.42,
            height: 0.85,
          },
    });

    const entry: TreasureVisualEntry = {
      def,
      anchorPos: new THREE.Vector3(
        placement.x,
        placement.y + (isKingChest ? 0.95 : 0.45),
        placement.z,
      ),
      glowMesh,
      glowMat,
      lidPivot: built.lidPivot,
      discovered: false,
      openProgress: 0,
    };
    treasureEntries.push(entry);
    treasureMap.set(def.id, entry);
  }

  // --- 2. 近接・発見お祝い用軽量きらめきパーティクル（Points 1 DC・通常時非表示） ---
  const sparkleTex = trackTex(createSparkleStarTexture());
  const sparklePositions = new Float32Array(SPARKLE_COUNT * 3);
  const sparklePhases = new Float32Array(SPARKLE_COUNT);
  const sparkleRadii = new Float32Array(SPARKLE_COUNT);
  for (let i = 0; i < SPARKLE_COUNT; i += 1) {
    sparklePhases[i] = (i / SPARKLE_COUNT) * Math.PI * 2;
    sparkleRadii[i] = 0.25 + ((i * 37) % 100) / 100 * 0.75;
  }
  const sparkleGeo = trackGeo(new THREE.BufferGeometry());
  const sparklePosAttr = new THREE.BufferAttribute(sparklePositions, 3);
  sparkleGeo.setAttribute('position', sparklePosAttr);
  const sparkleMat = trackMat(
    new THREE.PointsMaterial({
      map: sparkleTex,
      color: 0xfef08a,
      size: 0.42,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  const sparklePoints = new THREE.Points(sparkleGeo, sparkleMat);
  sparklePoints.name = 'IslandTreasureSparkles';
  sparklePoints.frustumCulled = false;
  sparklePoints.visible = false;
  group.add(sparklePoints);

  // --- 3. しおかぜ灯台 展望デッキ「観光用そうがんきょう」 ---
  const binoRoot = new THREE.Group();
  binoRoot.name = 'IslandLighthouseBinoculars';
  // 丸台座＋アンカーボルト4本＋テーパー支柱＋コインボックス
  addMesh(
    binoRoot,
    trackGeo(new THREE.CylinderGeometry(0.32, 0.36, 0.08, 16)),
    ironMat,
    0,
    0.04,
    0,
  );
  addMesh(
    binoRoot,
    trackGeo(new THREE.CylinderGeometry(0.18, 0.24, 0.14, 14)),
    ironMat,
    0,
    0.15,
    0,
  );
  for (let i = 0; i < 4; i += 1) {
    const a = (i / 4) * Math.PI * 2 + Math.PI * 0.25;
    addMesh(
      binoRoot,
      trackGeo(new THREE.CylinderGeometry(0.025, 0.025, 0.05, 8)),
      brassMat,
      Math.cos(a) * 0.26,
      0.09,
      Math.sin(a) * 0.26,
    );
  }
  addMesh(
    binoRoot,
    trackGeo(new THREE.CylinderGeometry(0.075, 0.105, 1.05, 14)),
    ironMat,
    0,
    0.7,
    0,
  );
  addMesh(
    binoRoot,
    trackGeo(new THREE.BoxGeometry(0.18, 0.24, 0.14)),
    scopeBodyMat,
    0,
    0.92,
    0.08,
  );
  addMesh(
    binoRoot,
    trackGeo(new THREE.BoxGeometry(0.05, 0.015, 0.02)),
    brassMat,
    0,
    0.98,
    0.155,
  );

  // 首振りヘッド（ヨー＋ピッチ）
  const binoYawPivot = new THREE.Group();
  binoYawPivot.position.set(0, 1.28, 0);
  binoYawPivot.rotation.y = ISLAND_BINOCULARS_SPEC.initialLookYaw;
  binoRoot.add(binoYawPivot);
  addMesh(
    binoYawPivot,
    trackGeo(new THREE.CylinderGeometry(0.085, 0.085, 0.14, 12)),
    brassMat,
    0,
    0,
    0,
  );

  const binoPitchPivot = new THREE.Group();
  binoPitchPivot.position.set(0, 0.12, 0);
  binoPitchPivot.rotation.x = ISLAND_BINOCULARS_SPEC.initialLookPitch;
  binoYawPivot.add(binoPitchPivot);

  // U字ヨーク＋ブリッジ＋2連鏡筒＋フード＋青レンズ＋ゴム接眼部
  addMesh(binoPitchPivot, trackGeo(new THREE.BoxGeometry(0.32, 0.06, 0.12)), scopeBodyMat, 0, -0.02, 0);
  for (const side of [-1, 1] as const) {
    const ox = side * 0.095;
    addMesh(
      binoPitchPivot,
      trackGeo(new THREE.CylinderGeometry(0.068, 0.052, 0.44, 14)),
      scopeBodyMat,
      ox,
      0.06,
      -0.06,
      Math.PI * 0.5,
    );
    addMesh(
      binoPitchPivot,
      trackGeo(new THREE.CylinderGeometry(0.074, 0.07, 0.09, 14)),
      brassMat,
      ox,
      0.06,
      -0.29,
      Math.PI * 0.5,
    );
    addMesh(
      binoPitchPivot,
      trackGeo(new THREE.CircleGeometry(0.062, 14)),
      lensGlassMat,
      ox,
      0.06,
      -0.31,
      0,
      Math.PI,
    );
    addMesh(
      binoPitchPivot,
      trackGeo(new THREE.CylinderGeometry(0.036, 0.044, 0.08, 12)),
      ironMat,
      ox,
      0.06,
      0.18,
      Math.PI * 0.5,
    );
  }

  placementRegistry.placeGroundedObject({
    object: binoRoot,
    parent: group,
    sampleGroundY: sampleIslandGroundY,
    x: ISLAND_BINOCULARS_SPEC.x,
    z: ISLAND_BINOCULARS_SPEC.z,
    halfW: 0.36,
    halfD: 0.36,
    yawRad: 0,
    grounding: {
      yOffset: ISLAND_BINOCULARS_SPEC.deckOffsetY,
    },
    collider: {
      kind: 'cylinder',
      id: 'island_lighthouse_binoculars',
      radius: 0.34,
      height: 1.48,
    },
  });

  // --- 4. 島内木製ベンチ 3 基（placementHelper.ts 経由で厳密接地＆OBB登録） ---
  const slatGeo = trackGeo(new THREE.BoxGeometry(1.74, 0.055, 0.14));
  const legGeo = trackGeo(new THREE.BoxGeometry(0.07, 0.44, 0.56));
  const backPostGeo = trackGeo(new THREE.BoxGeometry(0.065, 0.54, 0.07));
  const armrestGeo = trackGeo(new THREE.BoxGeometry(0.07, 0.05, 0.54));

  for (let i = 0; i < ISLAND_BENCH_PLACEMENTS.length; i += 1) {
    const bp = ISLAND_BENCH_PLACEMENTS[i];
    const bench = new THREE.Group();
    bench.name = `IslandWoodenBench_${bp.id}`;
    // 座面 3 枚スラット
    addMesh(bench, slatGeo, woodMat, 0, 0.44, -0.14);
    addMesh(bench, slatGeo, woodMat, 0, 0.44, 0.02);
    addMesh(bench, slatGeo, woodMat, 0, 0.44, 0.18);
    // 背もたれ 2 枚スラット
    addMesh(bench, slatGeo, woodMat, 0, 0.68, -0.25, -0.18);
    addMesh(bench, slatGeo, woodMat, 0, 0.84, -0.28, -0.18);
    // 鉄製脚・背柱・ひじ掛け
    for (const sx of [-0.74, 0.74] as const) {
      addMesh(bench, legGeo, ironMat, sx, 0.22, 0.01);
      addMesh(bench, backPostGeo, ironMat, sx, 0.64, -0.26, -0.18);
      addMesh(bench, armrestGeo, darkWoodMat, sx, 0.61, 0.02);
    }

    placementRegistry.placeGroundedObject({
      object: bench,
      parent: group,
      sampleGroundY: sampleIslandGroundY,
      x: bp.x,
      z: bp.z,
      halfW: 0.88,
      halfD: 0.36,
      yawRad: bp.yaw,
      grounding: {
        yOffset: bp.deckOffsetY,
      },
      collider: {
        kind: 'box',
        id: bp.id,
        halfW: 0.88,
        halfH: 0.48,
        halfD: 0.36,
        yawRad: bp.yaw,
      },
    });
  }

  let animTime = 0;
  let sparkleTargetId: string | null = null;
  let celebrationTargetId: string | null = null;
  let celebrationRemainingSec = 0;

  return {
    group,
    update: (dt: number) => {
      const safeDt = Math.max(0, Math.min(0.05, dt));
      animTime += safeDt;

      // 宝物オーラ脈動＆発見済み開封アニメ補間
      for (let i = 0; i < treasureEntries.length; i += 1) {
        const entry = treasureEntries[i];
        const targetOpen = entry.discovered ? 1.0 : 0.0;
        if (Math.abs(entry.openProgress - targetOpen) > 0.001) {
          entry.openProgress += (targetOpen - entry.openProgress) * Math.min(1, safeDt * 5.0);
        }
        if (entry.lidPivot) {
          if (entry.def.visualKind === 'pearl_clam') {
            entry.lidPivot.rotation.x = -0.82 - entry.openProgress * 0.48;
          } else if (entry.def.visualKind === 'compass') {
            entry.lidPivot.rotation.x = -1.25 - entry.openProgress * 0.55;
          } else if (entry.def.visualKind === 'gold_medal') {
            entry.lidPivot.rotation.y = 0.2 + animTime * (entry.discovered ? 0.35 : 0.9);
          }
        }
        if (entry.discovered) {
          entry.glowMat.opacity = 0.08 + Math.sin(animTime * 1.4 + i) * 0.025;
        } else {
          const base = entry.def.isGrandPrize ? 0.62 : 0.38;
          const amp = entry.def.isGrandPrize ? 0.2 : 0.14;
          entry.glowMat.opacity = base + Math.sin(animTime * 2.6 + i * 0.9) * amp;
        }
      }

      if (celebrationRemainingSec > 0) {
        celebrationRemainingSec = Math.max(0, celebrationRemainingSec - safeDt);
        if (celebrationRemainingSec === 0) {
          celebrationTargetId = null;
        }
      }

      // 軽量きらめきパーティクル（6m以内 or 発見直後のみ表示・ゼロアロケーション）
      const activeTargetId =
        celebrationRemainingSec > 0 && celebrationTargetId
          ? celebrationTargetId
          : sparkleTargetId;
      const activeEntry = activeTargetId ? treasureMap.get(activeTargetId) : undefined;
      if (!activeEntry) {
        if (sparklePoints.visible) {
          sparklePoints.visible = false;
        }
        return;
      }

      sparklePoints.visible = true;
      const isCelebrating = celebrationRemainingSec > 0 && celebrationTargetId === activeTargetId;
      const basePos = activeEntry.anchorPos;
      const speed = isCelebrating ? 2.8 : 1.5;
      const heightSpan = isCelebrating ? 1.85 : 0.95;
      const radiusScale = isCelebrating ? 1.5 : 0.72;
      sparkleMat.opacity = isCelebrating
        ? Math.min(1, celebrationRemainingSec * 0.75)
        : 0.78 + Math.sin(animTime * 5.0) * 0.18;

      for (let i = 0; i < SPARKLE_COUNT; i += 1) {
        const cycle = (animTime * (0.48 + (i % 5) * 0.08) + sparklePhases[i]) % 1.0;
        const angle = sparklePhases[i] + animTime * speed * (i % 2 === 0 ? 1 : -0.7);
        const rad = sparkleRadii[i] * radiusScale * (0.45 + cycle * 0.75);
        const o = i * 3;
        sparklePositions[o] = basePos.x + Math.cos(angle) * rad;
        sparklePositions[o + 1] = basePos.y + cycle * heightSpan;
        sparklePositions[o + 2] = basePos.z + Math.sin(angle) * rad;
      }
      sparklePosAttr.needsUpdate = true;
    },
    setDiscoveredTreasureIds: (ids: readonly string[]) => {
      const set = new Set(ids);
      for (let i = 0; i < treasureEntries.length; i += 1) {
        const e = treasureEntries[i];
        e.discovered = set.has(e.def.id);
      }
    },
    triggerTreasureDiscoveryEffect: (treasureId: string) => {
      const entry = treasureMap.get(treasureId);
      if (entry) {
        entry.discovered = true;
      }
      celebrationTargetId = treasureId;
      celebrationRemainingSec = 2.6;
    },
    setTreasureSparkleTarget: (treasureId: string | null) => {
      sparkleTargetId = treasureId;
    },
    setBinocularsHeadAim: (yawRad: number, pitchRad: number) => {
      binoYawPivot.rotation.y = yawRad;
      binoPitchPivot.rotation.x = pitchRad;
    },
    setBinocularsVisible: (visible: boolean) => {
      binoRoot.visible = visible;
    },
    dispose: () => {
      placementRegistry.dispose();
      for (let i = 0; i < trackedGeos.length; i += 1) trackedGeos[i].dispose();
      for (let i = 0; i < trackedMats.length; i += 1) trackedMats[i].dispose();
      for (let i = 0; i < trackedTexs.length; i += 1) trackedTexs[i].dispose();
      group.removeFromParent();
    },
  };
}
