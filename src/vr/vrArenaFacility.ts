/**
 * PHASE 7-ZF1: 竹芝ベイサイド『ZERO FRONTIER ARENA』3D 施設ビルダー ＆ 元の街駅前サイバー告知ボード。
 * - 配置座標・寸法・コライダー ID は `src/vr/vrTypes.ts` (`VR_ARENA_PLACEMENT`) に厳密準拠。
 * - `ExtrudeGeometry` ベベル曲線アーチリブ＋`TubeGeometry` ネオン縁取り＋2層吹き抜けガラスアトリウム＋
 *   ショールーム VR ダイブポッド 4 基＋屋上巨大回転ホログラム＆`roofMechMount` を標準 PBR で高品位造形。
 * - ShaderMaterial / THREE.Points / '/assets/' 直書き / castShadow 追加 / 毎フレーム GC 確保はすべてゼロ。
 */
import * as THREE from 'three';
import { getGltfLoader } from '../engine/loaders';
import type { CollisionWorld } from '../world/collisionWorld';
import { mergeSimpleGeometries } from '../world/infraGeometry';
import { PlacementRegistry } from '../world/placementHelper';
import { getOrCreateVrPbrTextures } from './vrPbrTextures';
import {
  createVrHeroMechModel,
  type VrClonedModelInstance,
} from './vrAssetModels';
import { VR_ARENA_PLACEMENT } from './vrTypes';

export interface VrRoofMechLoaderOptions {
  readonly glbUrl?: string;
}

export interface VrArenaFacilityHandle {
  readonly group: THREE.Group;
  readonly roofMechMount: THREE.Group;
  readonly loadOptionalRoofMechGlb: (glbUrl: string) => Promise<boolean>;
  readonly setNightFactor: (factor: number) => void;
  readonly update: (dt: number) => void;
  readonly dispose: () => void;
}

export interface CityVrPromoBoardHandle {
  readonly group: THREE.Group;
  readonly setNightFactor: (factor: number) => void;
  readonly update: (dt: number, isCityActive: boolean) => void;
  readonly dispose: () => void;
}

interface FloatingParticleSeed {
  readonly baseX: number;
  readonly baseY: number;
  readonly baseZ: number;
  readonly orbitRadius: number;
  readonly riseHeight: number;
  readonly speed: number;
  readonly phase: number;
  readonly scale: number;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function scaleGeometryUvs(
  geo: THREE.BufferGeometry,
  scaleU: number,
  scaleV: number,
): THREE.BufferGeometry {
  const uv = geo.getAttribute('uv');
  if (uv) {
    for (let i = 0; i < uv.count; i += 1) {
      uv.setXY(i, uv.getX(i) * scaleU, uv.getY(i) * scaleV);
    }
    uv.needsUpdate = true;
  }
  return geo;
}

function createExtrudedArchRibGeometry(
  depthX: number,
  heightY: number,
  thicknessZ: number,
  prowExtendX: number,
  bevel: number,
): THREE.BufferGeometry {
  const halfX = depthX * 0.5;
  const frontX = -halfX - prowExtendX;
  const backX = halfX;
  const crownX = 0;
  const archWall = 1.65;

  const shape = new THREE.Shape();
  // 外側流線型シルエット（前傾エアロプラウ → 屋上テラス → 後方テール）
  shape.moveTo(frontX + 1.4, 0);
  shape.quadraticCurveTo(frontX - 1.35, heightY * 0.52, frontX + 3.2, heightY * 0.94);
  shape.quadraticCurveTo(crownX - 3.6, heightY + 0.35, crownX + 4.4, heightY);
  shape.quadraticCurveTo(backX + 1.2, heightY * 0.88, backX + 0.4, 0);
  shape.lineTo(backX - archWall, 0);
  shape.quadraticCurveTo(backX - 0.55, heightY * 0.72, crownX + 3.0, heightY - 1.55);
  shape.quadraticCurveTo(crownX - 3.4, heightY - 1.4, frontX + 4.4, heightY * 0.78);
  shape.quadraticCurveTo(frontX + 0.55, heightY * 0.45, frontX + 3.1, 0);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thicknessZ,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel * 0.85,
    bevelSegments: 2,
    curveSegments: 18,
  });
  geo.translate(0, 0, -thicknessZ * 0.5);
  return scaleGeometryUvs(geo, 0.22, 0.22);
}

function createSweptWingGeometry(
  depthX: number,
  heightY: number,
  thicknessZ: number,
): THREE.BufferGeometry {
  const halfX = depthX * 0.5;
  const shape = new THREE.Shape();
  shape.moveTo(-halfX - 0.4, 0);
  shape.quadraticCurveTo(-halfX - 1.6, heightY * 0.45, -halfX + 2.8, heightY * 0.84);
  shape.quadraticCurveTo(0, heightY * 0.96, halfX - 1.6, heightY * 0.8);
  shape.quadraticCurveTo(halfX + 0.9, heightY * 0.48, halfX + 0.3, 0);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thicknessZ,
    bevelEnabled: true,
    bevelThickness: 0.14,
    bevelSize: 0.12,
    bevelSegments: 2,
    curveSegments: 16,
  });
  geo.translate(0, 0, -thicknessZ * 0.5);
  return scaleGeometryUvs(geo, 0.2, 0.2);
}

function createEnergyWingBladeGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, -0.35);
  shape.quadraticCurveTo(1.5, -0.15, 3.1, 0.95);
  shape.quadraticCurveTo(3.55, 1.35, 3.35, 1.65);
  shape.quadraticCurveTo(2.15, 0.98, 0.35, 0.42);
  shape.quadraticCurveTo(-0.18, 0.12, 0, -0.35);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.08,
    bevelEnabled: true,
    bevelThickness: 0.025,
    bevelSize: 0.02,
    bevelSegments: 1,
    curveSegments: 12,
  });
  geo.translate(0, 0, -0.04);
  return geo;
}

function createCurvedCounterGeometry(
  depthX: number,
  widthZ: number,
  heightY: number,
): THREE.BufferGeometry {
  // XZ 平面の流線型三日月カウンター形状を Y 方向へ押出し
  const halfZ = widthZ * 0.5;
  const shape = new THREE.Shape();
  shape.moveTo(-depthX * 0.4, -halfZ);
  shape.quadraticCurveTo(-depthX * 0.65, 0, -depthX * 0.4, halfZ);
  shape.lineTo(depthX * 0.42, halfZ - 0.18);
  shape.quadraticCurveTo(depthX * 0.24, 0, depthX * 0.42, -halfZ + 0.18);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: heightY,
    bevelEnabled: true,
    bevelThickness: 0.035,
    bevelSize: 0.03,
    bevelSegments: 2,
    curveSegments: 14,
  });
  // ExtrudeGeometry は XY 平面から +Z へ伸びるため -90° X回転して +Y 立ち上げ
  geo.rotateX(-Math.PI * 0.5);
  return scaleGeometryUvs(geo, 0.5, 0.5);
}

function createPromoWingLegGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-0.22, 0);
  shape.lineTo(0.24, 0);
  shape.quadraticCurveTo(0.16, 0.85, 0.12, 1.65);
  shape.lineTo(-0.14, 1.65);
  shape.quadraticCurveTo(-0.26, 0.8, -0.22, 0);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.24,
    bevelEnabled: true,
    bevelThickness: 0.03,
    bevelSize: 0.025,
    bevelSegments: 2,
    curveSegments: 10,
  });
  geo.translate(0, 0, -0.12);
  return scaleGeometryUvs(geo, 0.7, 0.7);
}

function disposeObjectSubtreeResources(root: THREE.Object3D): void {
  const seenGeos = new Set<THREE.BufferGeometry>();
  const seenMats = new Set<THREE.Material>();
  const seenTexs = new Set<THREE.Texture>();

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    if (mesh.geometry) {
      seenGeos.add(mesh.geometry);
    }
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (let i = 0; i < mats.length; i += 1) {
      const m = mats[i];
      if (!m) continue;
      seenMats.add(m);
      const std = m as THREE.MeshStandardMaterial;
      if (std.map) seenTexs.add(std.map);
      if (std.normalMap) seenTexs.add(std.normalMap);
      if (std.roughnessMap) seenTexs.add(std.roughnessMap);
      if (std.metalnessMap) seenTexs.add(std.metalnessMap);
      if (std.bumpMap) seenTexs.add(std.bumpMap);
      if (std.emissiveMap) seenTexs.add(std.emissiveMap);
      if (std.aoMap) seenTexs.add(std.aoMap);
      if (std.alphaMap) seenTexs.add(std.alphaMap);
    }
  });

  seenGeos.forEach((g) => g.dispose());
  seenMats.forEach((m) => m.dispose());
  seenTexs.forEach((t) => t.dispose());
}

function sanitizeLoadedMechGlb(sceneRoot: THREE.Object3D): void {
  sceneRoot.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (let i = 0; i < mats.length; i += 1) {
      const mat = mats[i] as THREE.MeshPhysicalMaterial | undefined;
      if (!mat) continue;
      // M1 iPad Air 二重パス回避: KHR_materials_transmission を必ず 0 にリセット
      if (typeof mat.transmission === 'number' && mat.transmission > 0) {
        mat.transmission = 0;
        mat.needsUpdate = true;
      }
    }
  });
}

// ===========================================================================
// 1. 竹芝『ZERO FRONTIER ARENA』本体＋拡張フューチャーデッキ構築
// ===========================================================================
export function buildTakeshibaVrArenaFacility(
  parent: THREE.Object3D,
  collisionWorld: CollisionWorld,
  maxAnisotropy: number,
  options?: VrRoofMechLoaderOptions,
): VrArenaFacilityHandle {
  const vrTex = getOrCreateVrPbrTextures(maxAnisotropy);
  const deck = VR_ARENA_PLACEMENT.deckRect;
  const opening = VR_ARENA_PLACEMENT.eastShoreOpening;
  const bld = VR_ARENA_PLACEMENT.building;
  const topY = deck.topY;

  const group = new THREE.Group();
  group.name = VR_ARENA_PLACEMENT.rootName;
  parent.add(group);

  const registry = new PlacementRegistry(collisionWorld);
  const ownedGeos: THREE.BufferGeometry[] = [];
  const ownedMats: THREE.Material[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    ownedGeos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    ownedMats.push(m);
    return m;
  };

  const addStaticMesh = (
    targetParent: THREE.Object3D,
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    name: string,
    receiveShadow = false,
  ): THREE.Mesh => {
    const mesh = new THREE.Mesh(trackGeo(geo), mat);
    mesh.name = name;
    mesh.castShadow = false;
    mesh.receiveShadow = receiveShadow;
    targetParent.add(mesh);
    return mesh;
  };

  const registerBoxCollider = (
    id: string,
    cx: number,
    cz: number,
    width: number,
    depth: number,
    minY: number,
    maxY: number,
    rotY = 0,
  ): void => {
    collisionWorld.upsertCollider(id, cx, cz, width, depth, rotY, minY, maxY, false);
    registry.registerColliderId(id);
  };

  // --- 共有 PBR マテリアル群（全マテリアルにテクスチャまたは透過・発光を明示） ---
  const deckTileMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: vrTex.deckTileMap,
      roughnessMap: vrTex.deckTileRoughnessMap,
      bumpMap: vrTex.deckTileBumpMap,
      bumpScale: 0.018,
      roughness: 0.88,
      metalness: 0.08,
      envMapIntensity: 0.82,
    }),
  );

  const seawallMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x6f7f90,
      map: vrTex.deckTileMap,
      roughnessMap: vrTex.deckTileRoughnessMap,
      bumpMap: vrTex.deckTileBumpMap,
      bumpScale: 0.028,
      roughness: 0.92,
      metalness: 0.14,
      envMapIntensity: 0.65,
    }),
  );

  const pearlPanelMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: vrTex.pearlPanelMap,
      roughnessMap: vrTex.pearlPanelRoughnessMap,
      bumpMap: vrTex.pearlPanelBumpMap,
      bumpScale: 0.02,
      emissive: new THREE.Color(0x38e8ff),
      emissiveMap: vrTex.pearlPanelEmissiveMap,
      emissiveIntensity: 0.45,
      roughness: 0.88,
      metalness: 0.34,
      envMapIntensity: 0.95,
    }),
  );

  const darkTitaniumMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x26384d,
      map: vrTex.pearlPanelMap,
      roughnessMap: vrTex.pearlPanelRoughnessMap,
      bumpMap: vrTex.pearlPanelBumpMap,
      bumpScale: 0.016,
      roughness: 0.72,
      metalness: 0.68,
      envMapIntensity: 0.92,
    }),
  );

  const cleanFloorMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: vrTex.cleanFloorMap,
      roughnessMap: vrTex.cleanFloorRoughnessMap,
      bumpMap: vrTex.cleanFloorBumpMap,
      bumpScale: 0.014,
      emissive: new THREE.Color(0x2ce8ff),
      emissiveMap: vrTex.cleanFloorEmissiveMap,
      emissiveIntensity: 0.55,
      roughness: 0.82,
      metalness: 0.18,
      envMapIntensity: 0.9,
    }),
  );

  const labWallMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: vrTex.labWallMap,
      roughnessMap: vrTex.labWallRoughnessMap,
      bumpMap: vrTex.labWallBumpMap,
      bumpScale: 0.022,
      emissive: new THREE.Color(0x22e4ff),
      emissiveMap: vrTex.labWallEmissiveMap,
      emissiveIntensity: 0.58,
      roughness: 0.84,
      metalness: 0.28,
      envMapIntensity: 0.88,
    }),
  );

  const facadeGlassMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xa5ecff,
      emissive: new THREE.Color(0x0c4a6e),
      emissiveIntensity: 0.18,
      roughness: 0.08,
      metalness: 0.24,
      transparent: true,
      opacity: 0.32,
      depthWrite: false,
      side: THREE.DoubleSide,
      envMapIntensity: 1.15,
    }),
  );

  const railGlassMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x8be9ff,
      emissive: new THREE.Color(0x0891b2),
      emissiveIntensity: 0.22,
      roughness: 0.12,
      metalness: 0.16,
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
      side: THREE.DoubleSide,
      envMapIntensity: 1.0,
    }),
  );

  const cyanNeonMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x9ef7ff,
      emissive: new THREE.Color(0x00e5ff),
      emissiveIntensity: 1.15,
      roughness: 0.2,
      metalness: 0.1,
    }),
  );

  const cobaltNeonMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x93c5fd,
      emissive: new THREE.Color(0x2563eb),
      emissiveIntensity: 1.05,
      roughness: 0.22,
      metalness: 0.12,
    }),
  );

  const warmCoveMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfff3d6,
      emissive: new THREE.Color(0xffcf82),
      emissiveIntensity: 0.95,
      roughness: 0.28,
      metalness: 0.08,
    }),
  );

  const logoSignMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: vrTex.arenaLogoSignMap,
      emissive: new THREE.Color(0xffffff),
      emissiveMap: vrTex.arenaLogoSignEmissiveMap,
      emissiveIntensity: 0.78,
      roughness: 0.22,
      metalness: 0.08,
      envMapIntensity: 0.85,
    }),
  );

  const bigVisionMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: vrTex.arenaBigVisionMap,
      emissive: new THREE.Color(0xffffff),
      emissiveMap: vrTex.arenaBigVisionEmissiveMap,
      emissiveIntensity: 0.72,
      roughness: 0.24,
      metalness: 0.06,
      envMapIntensity: 0.82,
    }),
  );

  const holoMonitorMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: vrTex.holoMonitorMap,
      emissive: new THREE.Color(0xffffff),
      emissiveMap: vrTex.holoMonitorEmissiveMap,
      emissiveIntensity: 0.88,
      roughness: 0.2,
      metalness: 0.08,
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
    }),
  );

  const holoRingCyanMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xb8fbff,
      emissive: new THREE.Color(0x00e5ff),
      emissiveIntensity: 1.35,
      roughness: 0.16,
      metalness: 0.18,
      transparent: true,
      opacity: 0.82,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );

  const holoRingBlueMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x93c5fd,
      emissive: new THREE.Color(0x3b82f6),
      emissiveIntensity: 1.25,
      roughness: 0.18,
      metalness: 0.18,
      transparent: true,
      opacity: 0.76,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );

  const holoBeamMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x38e8ff,
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    }),
  );

  const treeTrunkMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x566474,
      map: vrTex.deckTileMap,
      roughnessMap: vrTex.deckTileRoughnessMap,
      bumpMap: vrTex.deckTileBumpMap,
      bumpScale: 0.025,
      roughness: 0.85,
      metalness: 0.12,
    }),
  );

  const treeCanopyMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x2f6b5a,
      map: vrTex.deckTileMap,
      roughnessMap: vrTex.deckTileRoughnessMap,
      emissive: new THREE.Color(0x0ea5e9),
      emissiveIntensity: 0.22,
      roughness: 0.78,
      metalness: 0.04,
      envMapIntensity: 0.72,
    }),
  );

  // =========================================================================
  // 1-A. 拡張専用フューチャーデッキ（X∈[73.8, 122.0], Z∈[22.0, 59.0], topY=0.076）
  // =========================================================================
  const deckW = deck.maxX - deck.minX;
  const deckD = deck.maxZ - deck.minZ;
  const deckCx = (deck.minX + deck.maxX) * 0.5;
  const deckCz = (deck.minZ + deck.maxZ) * 0.5;
  const deckSlabThickness = 0.38;

  // 歩行可能サーフェス登録（X > 74 でも厳密に Y = 0.076 を保証）
  const deckWalkableId = 'vr_arena_future_deck_surface';
  collisionWorld.upsertWalkableSurface(
    deckWalkableId,
    deckCx,
    deckCz,
    deckW,
    deckD,
    0,
    'none',
    topY,
    topY,
    false,
  );

  // デッキ天板スラブ
  const deckTopGeo = new THREE.BoxGeometry(deckW, deckSlabThickness, deckD);
  scaleGeometryUvs(deckTopGeo, deckW / 3.2, deckD / 3.2);
  deckTopGeo.translate(deckCx, topY - deckSlabThickness * 0.5, deckCz);
  addStaticMesh(group, deckTopGeo, deckTileMat, 'VrDeckMainSlab', true);

  // 海側護岸ケーソン基礎（デッキ端より内側に 0.35m セットバックし海面 -1.35m 下まで完全接地）
  const caissonTopY = topY - deckSlabThickness - 0.02;
  const caissonBottomY = -2.25;
  const caissonH = caissonTopY - caissonBottomY;
  const caissonGeo = new THREE.BoxGeometry(deckW - 0.7, caissonH, deckD - 0.7);
  scaleGeometryUvs(caissonGeo, deckW / 4.0, caissonH / 2.0);
  caissonGeo.translate(deckCx, caissonBottomY + caissonH * 0.5, deckCz);
  addStaticMesh(group, caissonGeo, seawallMat, 'VrDeckSeawallCaisson', false);

  // 海中補強パイル杭（InstancedMesh 1 DC）
  const pilingPositions: Array<readonly [number, number]> = [];
  for (let x = deck.minX + 2.0; x <= deck.maxX - 1.5; x += 6.0) {
    pilingPositions.push([x, deck.minZ + 0.55]);
    pilingPositions.push([x, deck.maxZ - 0.55]);
  }
  for (let z = deck.minZ + 6.0; z <= deck.maxZ - 6.0; z += 6.0) {
    pilingPositions.push([deck.maxX - 0.55, z]);
  }
  const pilingGeo = trackGeo(new THREE.CylinderGeometry(0.28, 0.32, 2.08, 10));
  const pilingInst = new THREE.InstancedMesh(pilingGeo, seawallMat, pilingPositions.length);
  pilingInst.name = 'VrDeckMarinePilings';
  pilingInst.castShadow = false;
  pilingInst.receiveShadow = false;
  pilingInst.frustumCulled = false;
  const initDummy = new THREE.Object3D();
  for (let i = 0; i < pilingPositions.length; i += 1) {
    const [px, pz] = pilingPositions[i];
    initDummy.position.set(px, topY - deckSlabThickness - 1.02, pz);
    initDummy.rotation.set(0, 0, 0);
    initDummy.scale.set(1, 1, 1);
    initDummy.updateMatrix();
    pilingInst.setMatrixAt(i, initDummy.matrix);
  }
  pilingInst.instanceMatrix.needsUpdate = true;
  group.add(pilingInst);

  // デッキ上のシアン発光ガイドライン＆広場メダリオン（topY + 0.026 で Z ファイティング完全防止）
  const deckGlowParts: THREE.BufferGeometry[] = [];
  const stripY = topY + 0.026;
  const addDeckStrip = (cx: number, cz: number, w: number, d: number, rotY = 0): void => {
    const g = new THREE.BoxGeometry(w, 0.024, d);
    if (rotY !== 0) g.rotateY(rotY);
    g.translate(cx, stripY, cz);
    deckGlowParts.push(g);
  };
  // 開放口 (X=73.8, Z∈[45.2, 58.0]) から受付正面 (X=91.2, Z=42.0) へ導くガイド光条
  addDeckStrip(74.15, (opening.minZ + opening.maxZ) * 0.5, 0.16, opening.maxZ - opening.minZ - 0.8);
  addDeckStrip(83.2, 42.0, 15.2, 0.14);
  addDeckStrip(83.2, 38.4, 14.0, 0.1);
  addDeckStrip(83.2, 45.6, 14.0, 0.1);
  // 斜め導線（ゲート中央 (74.5, 51.6) → 広場中央 (84.2, 42.0)）
  addDeckStrip(79.35, 46.8, 13.4, 0.14, Math.PI * 0.25);
  // 外周デッキ縁取り光ライン
  addDeckStrip(deckCx, deck.minZ + 0.36, deckW - 1.2, 0.09);
  addDeckStrip(deckCx, deck.maxZ - 0.36, deckW - 1.2, 0.09);
  addDeckStrip(deck.maxX - 0.36, deckCz, 0.09, deckD - 1.2);
  addDeckStrip(deck.minX + 0.36, (deck.minZ + opening.minZ) * 0.5, 0.09, opening.minZ - deck.minZ - 0.8);

  // 広場中央発光サークル（X=84.4, Z=42.0）
  const plazaRingOuter = new THREE.RingGeometry(3.2, 3.44, 48);
  plazaRingOuter.rotateX(-Math.PI * 0.5);
  plazaRingOuter.translate(84.4, stripY + 0.012, 42.0);
  deckGlowParts.push(plazaRingOuter);

  const plazaRingInner = new THREE.RingGeometry(1.85, 2.02, 40);
  plazaRingInner.rotateX(-Math.PI * 0.5);
  plazaRingInner.translate(84.4, stripY + 0.012, 42.0);
  deckGlowParts.push(plazaRingInner);

  addStaticMesh(
    group,
    mergeSimpleGeometries(deckGlowParts, true),
    cyanNeonMat,
    'VrDeckCyanGuideStrips',
  );

  // =========================================================================
  // 1-B. 外周シアン強化ガラス手すり＆全周コライダー（西側 Z∈[45.2, 58.0] は開放厳守）
  // =========================================================================
  interface RailingRun {
    readonly id: string;
    readonly x0: number;
    readonly z0: number;
    readonly x1: number;
    readonly z1: number;
  }
  const railingRuns: readonly RailingRun[] = [
    { id: 'vr_arena_rail_north', x0: deck.minX + 0.14, z0: deck.minZ + 0.14, x1: deck.maxX - 0.14, z1: deck.minZ + 0.14 },
    { id: 'vr_arena_rail_east', x0: deck.maxX - 0.14, z0: deck.minZ + 0.14, x1: deck.maxX - 0.14, z1: deck.maxZ - 0.14 },
    { id: 'vr_arena_rail_south', x0: deck.minX + 0.14, z0: deck.maxZ - 0.14, x1: deck.maxX - 0.14, z1: deck.maxZ - 0.14 },
    { id: 'vr_arena_rail_west_north', x0: deck.minX + 0.14, z0: deck.minZ + 0.14, x1: deck.minX + 0.14, z1: opening.minZ - 0.12 },
  ];

  const railMetalParts: THREE.BufferGeometry[] = [];
  const railGlassParts: THREE.BufferGeometry[] = [];
  const railLedParts: THREE.BufferGeometry[] = [];
  const railPostCoords: Array<readonly [number, number, number]> = [];
  const railHeight = 1.12;

  for (let i = 0; i < railingRuns.length; i += 1) {
    const run = railingRuns[i];
    const dx = run.x1 - run.x0;
    const dz = run.z1 - run.z0;
    const len = Math.hypot(dx, dz);
    const cx = (run.x0 + run.x1) * 0.5;
    const cz = (run.z0 + run.z1) * 0.5;
    const isAlongX = Math.abs(dx) >= Math.abs(dz);
    const rotY = isAlongX ? 0 : Math.PI * 0.5;

    // 上部手すりバー
    const topBar = new THREE.BoxGeometry(len, 0.065, 0.085);
    scaleGeometryUvs(topBar, len * 0.5, 0.25);
    if (rotY !== 0) topBar.rotateY(rotY);
    topBar.translate(cx, topY + railHeight, cz);
    railMetalParts.push(topBar);

    // 下部幅木カーブ
    const kickCurb = new THREE.BoxGeometry(len, 0.12, 0.16);
    scaleGeometryUvs(kickCurb, len * 0.5, 0.25);
    if (rotY !== 0) kickCurb.rotateY(rotY);
    kickCurb.translate(cx, topY + 0.06, cz);
    railMetalParts.push(kickCurb);

    // 手すり下シアンLEDライン（上部バー底面より 0.025m 下に分離）
    const ledStrip = new THREE.BoxGeometry(len - 0.16, 0.024, 0.036);
    if (rotY !== 0) ledStrip.rotateY(rotY);
    ledStrip.translate(cx, topY + railHeight - 0.058, cz);
    railLedParts.push(ledStrip);

    // シアン強化ガラスパネル
    const glassPanel = new THREE.BoxGeometry(len - 0.18, railHeight - 0.24, 0.028);
    if (rotY !== 0) glassPanel.rotateY(rotY);
    glassPanel.translate(cx, topY + 0.14 + (railHeight - 0.24) * 0.5, cz);
    railGlassParts.push(glassPanel);

    // 支柱座標収集（2.6m ピッチ）
    const postCount = Math.max(2, Math.round(len / 2.6) + 1);
    for (let p = 0; p < postCount; p += 1) {
      const t = p / (postCount - 1);
      railPostCoords.push([run.x0 + dx * t, topY, run.z0 + dz * t]);
    }

    // 転落防止 OBB コライダー登録
    registerBoxCollider(
      run.id,
      cx,
      cz,
      isAlongX ? len : 0.34,
      isAlongX ? 0.34 : len,
      topY,
      topY + 1.45,
      0,
    );
  }

  addStaticMesh(group, mergeSimpleGeometries(railMetalParts, true), darkTitaniumMat, 'VrDeckRailFrames');
  addStaticMesh(group, mergeSimpleGeometries(railLedParts, true), cyanNeonMat, 'VrDeckRailNeon');
  addStaticMesh(group, mergeSimpleGeometries(railGlassParts, true), railGlassMat, 'VrDeckRailGlass');

  const railPostGeo = trackGeo(new THREE.CylinderGeometry(0.038, 0.046, railHeight, 8));
  railPostGeo.translate(0, railHeight * 0.5, 0);
  const railPostInst = new THREE.InstancedMesh(railPostGeo, darkTitaniumMat, railPostCoords.length);
  railPostInst.name = 'VrDeckRailPosts';
  railPostInst.castShadow = false;
  railPostInst.receiveShadow = false;
  railPostInst.frustumCulled = false;
  for (let i = 0; i < railPostCoords.length; i += 1) {
    const [px, py, pz] = railPostCoords[i];
    initDummy.position.set(px, py, pz);
    initDummy.rotation.set(0, 0, 0);
    initDummy.scale.set(1, 1, 1);
    initDummy.updateMatrix();
    railPostInst.setMatrixAt(i, initDummy.matrix);
  }
  railPostInst.instanceMatrix.needsUpdate = true;
  group.add(railPostInst);

  // =========================================================================
  // 1-C. アリーナ本体グループ（中心 (105.0, topY, 42.0), 正面 -X 向き）
  // =========================================================================
  const arenaGroup = new THREE.Group();
  arenaGroup.name = 'ZeroFrontierArenaBuilding';
  arenaGroup.position.set(bld.centerX, topY, bld.centerZ);
  group.add(arenaGroup);

  // 建物本体 OBB コライダー（正面壁 X=94.0 から奥 X=116.0, Z∈[27.0, 57.0]）
  registerBoxCollider(
    bld.id,
    bld.centerX,
    bld.centerZ,
    bld.depthX,
    bld.widthZ,
    topY,
    topY + bld.heightY + 0.5,
    0,
  );

  // --- (i) 流線型多層アーチ外殻（ExtrudeGeometry ベベル付き曲線リブ群＋曲面シェル） ---
  const pearlShellParts: THREE.BufferGeometry[] = [];
  const ribZOffsets = [-13.8, -9.6, -5.2, 0.0, 5.2, 9.6, 13.8];
  for (let i = 0; i < ribZOffsets.length; i += 1) {
    const rz = ribZOffsets[i];
    const distNorm = Math.abs(rz) / 14.0;
    const ribHeight = bld.heightY - distNorm * distNorm * 1.8;
    const prowExt = (1.0 - distNorm * 0.65) * 1.15;
    const ribThick = i === 3 ? 0.92 : 0.72;
    const ribGeo = createExtrudedArchRibGeometry(
      bld.depthX - 0.6,
      ribHeight,
      ribThick,
      prowExt,
      0.13,
    );
    ribGeo.translate(0, 0, rz);
    pearlShellParts.push(ribGeo);
  }

  // 南北スウェプトウイング外殻（流線型翼状サイドウォール）
  const northWing = createSweptWingGeometry(bld.depthX - 0.8, 12.8, 0.75);
  northWing.translate(0.2, 0, -14.55);
  pearlShellParts.push(northWing);

  const southWing = createSweptWingGeometry(bld.depthX - 0.8, 12.8, 0.75);
  southWing.translate(0.2, 0, 14.55);
  pearlShellParts.push(southWing);

  // 曲面ルーフ外殻（Z 方向に滑らかに膨らむ円筒弧シェル、箱の天板を回避）
  // CylinderGeometry: x = R*sin(theta), z = R*cos(theta)。rotateZ(+PI/2) 後に y' = +x となるため theta=PI/2 を頂点にする
  const roofCurveGeo = new THREE.CylinderGeometry(
    16.5,
    16.5,
    19.6,
    24,
    1,
    true,
    Math.PI * 0.16,
    Math.PI * 0.68,
  );
  roofCurveGeo.rotateZ(Math.PI * 0.5);
  roofCurveGeo.scale(1.0, 0.28, 1.0);
  roofCurveGeo.translate(0.6, bld.heightY - 4.72, 0);
  scaleGeometryUvs(roofCurveGeo, 4.5, 4.5);
  pearlShellParts.push(roofCurveGeo);

  // 後面（東側 +X）の曲面バックシェル（openEnded=true で内部横断キャップを防止）
  const backShellGeo = new THREE.CylinderGeometry(
    14.8,
    15.0,
    bld.heightY - 1.4,
    24,
    1,
    true,
    Math.PI * 0.06,
    Math.PI * 0.88,
  );
  backShellGeo.scale(0.24, 1.0, 1.0);
  backShellGeo.translate(7.6, (bld.heightY - 1.4) * 0.5, 0);
  scaleGeometryUvs(backShellGeo, 4.0, 3.0);
  pearlShellParts.push(backShellGeo);

  // 入口大キャノピーひさし（正面 -X 受付スタッフ上を優雅に覆う流線型オーニング）
  const canopyShape = new THREE.Shape();
  canopyShape.moveTo(-10.2, 4.55);
  canopyShape.quadraticCurveTo(-12.6, 5.25, -14.2, 4.82);
  canopyShape.lineTo(-14.0, 4.46);
  canopyShape.quadraticCurveTo(-12.2, 4.72, -10.2, 4.18);
  canopyShape.closePath();
  const canopyGeo = new THREE.ExtrudeGeometry(canopyShape, {
    depth: 10.6,
    bevelEnabled: true,
    bevelThickness: 0.12,
    bevelSize: 0.08,
    bevelSegments: 2,
    curveSegments: 14,
  });
  canopyGeo.translate(0, 0, -5.3);
  scaleGeometryUvs(canopyGeo, 0.35, 0.35);
  pearlShellParts.push(canopyGeo);

  addStaticMesh(
    arenaGroup,
    mergeSimpleGeometries(pearlShellParts, true),
    pearlPanelMat,
    'VrArenaPearlArchShell',
    true,
  );

  // --- (ii) 流線型アーチのエッジを縁取るシアン＆ブルー発光ネオンチューブ ---
  const cyanTubeParts: THREE.BufferGeometry[] = [];
  const blueTubeParts: THREE.BufferGeometry[] = [];

  // 正面大アーチの曲線ネオンフレーム（シアン外周＋ブルー内周）
  const frontOuterArchCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-10.5, 0.15, -14.2),
    new THREE.Vector3(-11.4, 5.8, -13.6),
    new THREE.Vector3(-11.6, 11.4, -8.8),
    new THREE.Vector3(-11.55, 13.4, 0.0),
    new THREE.Vector3(-11.6, 11.4, 8.8),
    new THREE.Vector3(-11.4, 5.8, 13.6),
    new THREE.Vector3(-10.5, 0.15, 14.2),
  ]);
  cyanTubeParts.push(new THREE.TubeGeometry(frontOuterArchCurve, 48, 0.11, 8, false));

  const frontInnerArchCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-10.75, 0.15, -11.6),
    new THREE.Vector3(-11.35, 5.4, -10.8),
    new THREE.Vector3(-11.5, 9.2, -6.5),
    new THREE.Vector3(-11.5, 10.1, 0.0),
    new THREE.Vector3(-11.5, 9.2, 6.5),
    new THREE.Vector3(-11.35, 5.4, 10.8),
    new THREE.Vector3(-10.75, 0.15, 11.6),
  ]);
  blueTubeParts.push(new THREE.TubeGeometry(frontInnerArchCurve, 44, 0.085, 8, false));

  // 各アーチリブの頂部スイープネオン（シアン＆ブルー交互）
  const neonRibIndices = [0, 2, 3, 4, 6];
  for (let n = 0; n < neonRibIndices.length; n += 1) {
    const idx = neonRibIndices[n];
    const rz = ribZOffsets[idx];
    const distNorm = Math.abs(rz) / 14.0;
    const h = bld.heightY - distNorm * distNorm * 1.8;
    const prow = (1.0 - distNorm * 0.65) * 1.15;
    const fx = -bld.depthX * 0.5 - prow;
    const ribCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(fx + 0.5, 1.4, rz),
      new THREE.Vector3(fx + 0.85, h * 0.62, rz),
      new THREE.Vector3(fx + 3.6, h * 0.96, rz),
      new THREE.Vector3(1.8, h + 0.16, rz),
      new THREE.Vector3(bld.depthX * 0.5 - 0.1, h * 0.84, rz),
      new THREE.Vector3(bld.depthX * 0.5 + 0.35, 1.2, rz),
    ]);
    const tube = new THREE.TubeGeometry(ribCurve, 28, 0.075, 6, false);
    if (n % 2 === 0) {
      cyanTubeParts.push(tube);
    } else {
      blueTubeParts.push(tube);
    }
  }

  // キャノピー先端シアンネオンエッジ
  const canopyEdgeCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-14.28, 4.68, -5.25),
    new THREE.Vector3(-14.34, 4.74, 0),
    new THREE.Vector3(-14.28, 4.68, 5.25),
  ]);
  cyanTubeParts.push(new THREE.TubeGeometry(canopyEdgeCurve, 18, 0.065, 6, false));

  addStaticMesh(
    arenaGroup,
    mergeSimpleGeometries(cyanTubeParts, true),
    cyanNeonMat,
    'VrArenaCyanNeonTubes',
  );
  addStaticMesh(
    arenaGroup,
    mergeSimpleGeometries(blueTubeParts, true),
    cobaltNeonMat,
    'VrArenaBlueNeonTubes',
  );

  // --- (iii) ワイド曲面ガラスファサード＋アルミマリオン枠 ---
  const facadeRadius = 26.0;
  const facadeArcAngle = 0.94; // 約 24.4m 幅を優雅な曲面ガラスで形成
  const facadeHeight = 11.4;
  const facadeGlassGeo = new THREE.CylinderGeometry(
    facadeRadius,
    facadeRadius,
    facadeHeight,
    24,
    1,
    true,
    -Math.PI * 0.5 - facadeArcAngle * 0.5,
    facadeArcAngle,
  );
  // 円筒中心を +X 側へオフセットして -X 前面が緩やかに前方へ張り出す曲面カーテンウォールにする
  const facadeCenterX = -10.5 + facadeRadius;
  facadeGlassGeo.translate(facadeCenterX, facadeHeight * 0.5 + 0.08, 0);
  addStaticMesh(arenaGroup, facadeGlassGeo, facadeGlassMat, 'VrArenaCurvedGlassFacade');

  // アルミマリオン枠（縦マリオン 11 本 + 横トランサム 4 段）
  const mullionParts: THREE.BufferGeometry[] = [];
  const verticalMullionCount = 11;
  for (let m = 0; m < verticalMullionCount; m += 1) {
    const t = m / (verticalMullionCount - 1);
    const angle = -Math.PI * 0.5 - facadeArcAngle * 0.5 + facadeArcAngle * t;
    const mx = facadeCenterX + Math.sin(angle) * (facadeRadius + 0.05);
    const mz = Math.cos(angle) * (facadeRadius + 0.05);
    const post = new THREE.BoxGeometry(0.11, facadeHeight + 0.1, 0.14);
    post.rotateY(angle + Math.PI * 0.5);
    post.translate(mx, facadeHeight * 0.5 + 0.08, mz);
    mullionParts.push(post);
  }
  const transomYs = [0.16, 3.6, 6.35, 9.2, 11.45];
  for (let r = 0; r < transomYs.length; r += 1) {
    const ty = transomYs[r];
    const pts: THREE.Vector3[] = [];
    for (let s = 0; s <= 16; s += 1) {
      const a = -Math.PI * 0.5 - facadeArcAngle * 0.5 + facadeArcAngle * (s / 16);
      pts.push(
        new THREE.Vector3(
          facadeCenterX + Math.sin(a) * (facadeRadius + 0.06),
          ty,
          Math.cos(a) * (facadeRadius + 0.06),
        ),
      );
    }
    const barCurve = new THREE.CatmullRomCurve3(pts);
    mullionParts.push(new THREE.TubeGeometry(barCurve, 20, 0.065, 6, false));
  }
  addStaticMesh(
    arenaGroup,
    mergeSimpleGeometries(mullionParts, true),
    darkTitaniumMat,
    'VrArenaFacadeMullions',
  );

  // --- (iv) 2層吹き抜けロビー空間（1F・2F床スラブ、吹抜け手すり、暖色＋シアン間接照明、研究所背景壁） ---
  const interiorFloorParts: THREE.BufferGeometry[] = [];
  // 1F ロビー床（デッキ topY から +0.032m 分離）
  const lobbyFloor1F = new THREE.BoxGeometry(18.6, 0.04, 26.8);
  scaleGeometryUvs(lobbyFloor1F, 6.0, 8.5);
  lobbyFloor1F.translate(-0.8, 0.052, 0);
  interiorFloorParts.push(lobbyFloor1F);

  // 2F 馬蹄型吹き抜けメザニン床スラブ（奥側＋左右ギャラリー、中央は吹き抜け）
  const mezBack = new THREE.BoxGeometry(6.8, 0.34, 26.2);
  scaleGeometryUvs(mezBack, 2.5, 8.5);
  mezBack.translate(5.0, 6.1, 0);
  interiorFloorParts.push(mezBack);

  const mezNorth = new THREE.BoxGeometry(9.6, 0.34, 5.6);
  scaleGeometryUvs(mezNorth, 3.2, 2.0);
  mezNorth.translate(-3.0, 6.1, -10.2);
  interiorFloorParts.push(mezNorth);

  const mezSouth = new THREE.BoxGeometry(9.6, 0.34, 5.6);
  scaleGeometryUvs(mezSouth, 3.2, 2.0);
  mezSouth.translate(-3.0, 6.1, 10.2);
  interiorFloorParts.push(mezSouth);

  addStaticMesh(
    arenaGroup,
    mergeSimpleGeometries(interiorFloorParts, true),
    cleanFloorMat,
    'VrArenaAtriumFloors',
    false,
  );

  // 2F 吹き抜け手すり（ガラス＋上部フレーム）
  const mezGlassParts: THREE.BufferGeometry[] = [];
  const mezBackGlass = new THREE.BoxGeometry(0.04, 1.05, 14.8);
  mezBackGlass.translate(1.65, 6.8, 0);
  mezGlassParts.push(mezBackGlass);
  const mezNorthGlass = new THREE.BoxGeometry(9.2, 1.05, 0.04);
  mezNorthGlass.translate(-2.95, 6.8, -7.45);
  mezGlassParts.push(mezNorthGlass);
  const mezSouthGlass = new THREE.BoxGeometry(9.2, 1.05, 0.04);
  mezSouthGlass.translate(-2.95, 6.8, 7.45);
  mezGlassParts.push(mezSouthGlass);
  addStaticMesh(
    arenaGroup,
    mergeSimpleGeometries(mezGlassParts, true),
    railGlassMat,
    'VrArenaAtriumRailings',
  );

  // 2F メザニン縁 暖色間接照明コーブ＋1F/2F シアンアクセント照明
  const warmCoveParts: THREE.BufferGeometry[] = [];
  const coveBack = new THREE.BoxGeometry(0.16, 0.08, 15.0);
  coveBack.translate(1.56, 5.9, 0);
  warmCoveParts.push(coveBack);
  const coveNorth = new THREE.BoxGeometry(9.4, 0.08, 0.16);
  coveNorth.translate(-2.95, 5.9, -7.36);
  warmCoveParts.push(coveNorth);
  const coveSouth = new THREE.BoxGeometry(9.4, 0.08, 0.16);
  coveSouth.translate(-2.95, 5.9, 7.36);
  warmCoveParts.push(coveSouth);
  // 天井間接照明バー
  const ceilWarm1 = new THREE.BoxGeometry(10.0, 0.12, 0.24);
  ceilWarm1.translate(-2.0, 11.8, -4.4);
  warmCoveParts.push(ceilWarm1);
  const ceilWarm2 = new THREE.BoxGeometry(10.0, 0.12, 0.24);
  ceilWarm2.translate(-2.0, 11.8, 4.4);
  warmCoveParts.push(ceilWarm2);
  addStaticMesh(
    arenaGroup,
    mergeSimpleGeometries(warmCoveParts, true),
    warmCoveMat,
    'VrArenaWarmIndirectLighting',
  );

  // 吹き抜け奥の SF 研究所バックウォール＆2F ホログラム壁面モニター
  const labInteriorParts: THREE.BufferGeometry[] = [];
  const backWall = new THREE.BoxGeometry(0.5, 13.0, 26.8);
  scaleGeometryUvs(backWall, 6.5, 3.2);
  backWall.translate(8.3, 6.55, 0);
  labInteriorParts.push(backWall);

  // 吹き抜け空間の彫刻的デザイン柱 2 本
  const colPositionsZ = [-7.3, 7.3];
  for (let i = 0; i < colPositionsZ.length; i += 1) {
    const colGeo = new THREE.CylinderGeometry(0.42, 0.56, 12.6, 12);
    scaleGeometryUvs(colGeo, 1.5, 3.0);
    colGeo.translate(1.4, 6.32, colPositionsZ[i]);
    labInteriorParts.push(colGeo);
  }
  addStaticMesh(
    arenaGroup,
    mergeSimpleGeometries(labInteriorParts, true),
    labWallMat,
    'VrArenaInteriorLabWalls',
  );

  // 2F ギャラリー背面の大型ホログラムモニター 2 基（ガラス越しに外から視認可能）
  const monitorZs = [-4.2, 4.2];
  for (let i = 0; i < monitorZs.length; i += 1) {
    const mon = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(3.6, 2.4)), holoMonitorMat);
    mon.name = `VrArenaInteriorHoloMonitor_${i}`;
    mon.position.set(7.92, 8.4, monitorZs[i]);
    mon.rotation.y = -Math.PI * 0.5;
    mon.castShadow = false;
    arenaGroup.add(mon);
  }

  // --- (v) 入口大アーチ上ロゴ看板「ZERO FRONTIER ARENA」＋大型サイバービジョン ---
  // メインロゴ看板（正面 -X 向き、幅 11.2m × 高 3.8m）
  const logoFrameGeo = new THREE.BoxGeometry(0.36, 4.16, 11.6);
  scaleGeometryUvs(logoFrameGeo, 2.0, 2.0);
  logoFrameGeo.translate(-11.55, 11.15, 0);
  addStaticMesh(arenaGroup, logoFrameGeo, darkTitaniumMat, 'VrArenaLogoSignFrame');

  const logoTrimParts: THREE.BufferGeometry[] = [];
  const logoTrimTop = new THREE.BoxGeometry(0.42, 0.09, 11.72);
  logoTrimTop.translate(-11.56, 13.26, 0);
  logoTrimParts.push(logoTrimTop);
  const logoTrimBot = new THREE.BoxGeometry(0.42, 0.09, 11.72);
  logoTrimBot.translate(-11.56, 9.04, 0);
  logoTrimParts.push(logoTrimBot);
  addStaticMesh(arenaGroup, mergeSimpleGeometries(logoTrimParts, true), cyanNeonMat, 'VrArenaLogoSignTrim');

  // 発光ロゴ面（フレーム前面 X=-11.73 から 3.5cm 分離し Z-fighting 完全ゼロ）
  const logoFace = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(11.1, 3.75)), logoSignMat);
  logoFace.name = 'VrArenaLogoSignFace';
  logoFace.position.set(-11.765, 11.15, 0);
  logoFace.rotation.y = -Math.PI * 0.5;
  logoFace.castShadow = false;
  arenaGroup.add(logoFace);

  // 大型サイバービジョン（南側フロント翼に斜め配置しアプローチ広場から一望可能）
  const bigVisionGroup = new THREE.Group();
  bigVisionGroup.name = 'VrArenaBigCyberVision';
  bigVisionGroup.position.set(-11.05, 6.4, 9.65);
  bigVisionGroup.rotation.y = -Math.PI * 0.5 - 0.24;
  arenaGroup.add(bigVisionGroup);

  const visionBezel = new THREE.Mesh(
    trackGeo(scaleGeometryUvs(new THREE.BoxGeometry(7.24, 3.74, 0.34), 2.5, 1.5)),
    darkTitaniumMat,
  );
  visionBezel.castShadow = false;
  bigVisionGroup.add(visionBezel);

  const visionNeonTop = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(7.32, 0.08, 0.38)), cyanNeonMat);
  visionNeonTop.position.y = 1.9;
  visionNeonTop.castShadow = false;
  bigVisionGroup.add(visionNeonTop);

  const visionNeonBot = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(7.32, 0.08, 0.38)), cobaltNeonMat);
  visionNeonBot.position.y = -1.9;
  visionNeonBot.castShadow = false;
  bigVisionGroup.add(visionNeonBot);

  // フレーム前面 Z=+0.17 から 3.2cm 分離
  const visionScreen = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(6.92, 3.46)), bigVisionMat);
  visionScreen.position.z = 0.202;
  visionScreen.castShadow = false;
  bigVisionGroup.add(visionScreen);

  // 北側フロント翼の対称サイバーテレメトリビジョン
  const northVisionGroup = new THREE.Group();
  northVisionGroup.name = 'VrArenaNorthTelemetryVision';
  northVisionGroup.position.set(-11.05, 6.4, -9.65);
  northVisionGroup.rotation.y = -Math.PI * 0.5 + 0.24;
  arenaGroup.add(northVisionGroup);

  const northBezel = new THREE.Mesh(
    trackGeo(scaleGeometryUvs(new THREE.BoxGeometry(5.6, 3.6, 0.32), 2.0, 1.4)),
    darkTitaniumMat,
  );
  northBezel.castShadow = false;
  northVisionGroup.add(northBezel);

  const northScreen = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(5.2, 3.25)), holoMonitorMat);
  northScreen.position.z = 0.195;
  northScreen.castShadow = false;
  northVisionGroup.add(northScreen);

  // --- (vi) 入口脇ガラス張りショールーム内 VR ダイブポッド 4 基 ---
  const divePodSpecs: ReadonlyArray<{ readonly x: number; readonly z: number; readonly yaw: number }> = [
    { x: -6.8, z: -9.3, yaw: -Math.PI * 0.42 },
    { x: -6.8, z: -6.1, yaw: -Math.PI * 0.48 },
    { x: -6.8, z: 6.1, yaw: -Math.PI * 0.52 },
    { x: -6.8, z: 9.3, yaw: -Math.PI * 0.58 },
  ];
  const podOuterRings: THREE.Mesh[] = [];
  const podInnerRings: THREE.Mesh[] = [];

  const podBaseGeo = trackGeo(new THREE.CylinderGeometry(1.12, 1.24, 0.16, 20));
  const podGlowCircleGeo = trackGeo(new THREE.RingGeometry(0.95, 1.18, 28));
  podGlowCircleGeo.rotateX(-Math.PI * 0.5);
  const podShellArcGeo = trackGeo(
    scaleGeometryUvs(
      new THREE.CylinderGeometry(0.96, 1.04, 2.35, 18, 1, true, Math.PI * 0.58, Math.PI * 0.84),
      1.5,
      1.5,
    ),
  );
  const podSeatGeo = trackGeo(
    scaleGeometryUvs(new THREE.BoxGeometry(0.72, 0.44, 0.64), 0.6, 0.5),
  );
  const podBackrestGeo = trackGeo(
    scaleGeometryUvs(new THREE.BoxGeometry(0.68, 0.92, 0.16), 0.6, 0.8),
  );
  const podRingOuterGeo = trackGeo(new THREE.TorusGeometry(1.06, 0.032, 8, 32));
  const podRingInnerGeo = trackGeo(new THREE.TorusGeometry(0.84, 0.024, 8, 28));

  for (let i = 0; i < divePodSpecs.length; i += 1) {
    const sp = divePodSpecs[i];
    const podGroup = new THREE.Group();
    podGroup.name = `VrDivePod_${i + 1}`;
    podGroup.position.set(sp.x, 0.074, sp.z);
    podGroup.rotation.y = sp.yaw;
    arenaGroup.add(podGroup);

    const base = new THREE.Mesh(podBaseGeo, darkTitaniumMat);
    base.position.y = 0.08;
    base.castShadow = false;
    podGroup.add(base);

    const floorGlow = new THREE.Mesh(podGlowCircleGeo, cyanNeonMat);
    floorGlow.position.y = 0.184;
    floorGlow.castShadow = false;
    podGroup.add(floorGlow);

    const shell = new THREE.Mesh(podShellArcGeo, pearlPanelMat);
    shell.position.y = 1.32;
    shell.castShadow = false;
    podGroup.add(shell);

    const seat = new THREE.Mesh(podSeatGeo, darkTitaniumMat);
    seat.position.set(0, 0.5, 0.08);
    seat.castShadow = false;
    podGroup.add(seat);

    const backrest = new THREE.Mesh(podBackrestGeo, pearlPanelMat);
    backrest.position.set(0, 1.05, -0.24);
    backrest.rotation.x = -0.24;
    backrest.castShadow = false;
    podGroup.add(backrest);

    const ringOuter = new THREE.Mesh(podRingOuterGeo, holoRingCyanMat);
    ringOuter.position.y = 1.48;
    ringOuter.rotation.set(0.45, 0, 0.25);
    ringOuter.castShadow = false;
    podGroup.add(ringOuter);
    podOuterRings.push(ringOuter);

    const ringInner = new THREE.Mesh(podRingInnerGeo, holoRingBlueMat);
    ringInner.position.y = 1.48;
    ringInner.rotation.set(-0.55, 0.4, -0.2);
    ringInner.castShadow = false;
    podGroup.add(ringInner);
    podInnerRings.push(ringInner);
  }

  // --- (vii) エントランス正面の洗練された受付カウンター（スタッフ X=93.3, Z=42.0 の直前） ---
  const counterWorldX = 92.35;
  const counterWorldZ = VR_ARENA_PLACEMENT.reception.staffZ;
  const counterGroup = new THREE.Group();
  counterGroup.name = 'VrArenaReceptionCounter';
  counterGroup.position.set(counterWorldX, topY, counterWorldZ);
  group.add(counterGroup);

  const counterBodyGeo = createCurvedCounterGeometry(0.76, 4.4, 0.92);
  counterBodyGeo.translate(0, 0.035, 0);
  addStaticMesh(counterGroup, counterBodyGeo, pearlPanelMat, 'VrReceptionDeskBody', true);

  // ダークチタン天板（天面 Y≈1.08、本体と Z-fighting ゼロの分離段差）
  const counterTopGeo = createCurvedCounterGeometry(0.86, 4.56, 0.05);
  counterTopGeo.translate(0, 1.01, 0);
  addStaticMesh(counterGroup, counterTopGeo, darkTitaniumMat, 'VrReceptionDeskTop', false);

  // カウンター足元＆エッジのシアン発光ライン
  const counterLedParts: THREE.BufferGeometry[] = [];
  const baseGlowStrip = new THREE.BoxGeometry(0.05, 0.05, 4.1);
  baseGlowStrip.translate(-0.41, 0.06, 0);
  counterLedParts.push(baseGlowStrip);
  const topGlowStrip = new THREE.BoxGeometry(0.05, 0.04, 4.35);
  topGlowStrip.translate(-0.44, 0.93, 0);
  counterLedParts.push(topGlowStrip);
  addStaticMesh(
    counterGroup,
    mergeSimpleGeometries(counterLedParts, true),
    cyanNeonMat,
    'VrReceptionDeskGlow',
  );

  // カウンター上の浮遊ホログラム受付モニター
  const deskHolo = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(1.18, 0.62)), holoMonitorMat);
  deskHolo.position.set(-0.08, 1.38, 0);
  deskHolo.rotation.y = -Math.PI * 0.5;
  deskHolo.castShadow = false;
  counterGroup.add(deskHolo);

  // 受付カウンター OBB コライダー（スタッフ X=93.3 とプレイヤー X=91.2 の間）
  registerBoxCollider(
    'vr_arena_reception_counter',
    counterWorldX,
    counterWorldZ,
    0.84,
    4.65,
    topY,
    topY + 1.65,
    0,
  );

  // =========================================================================
  // 1-D. 屋上テラス ホログラム投影台・巨大回転ロゴリング・専用 roofMechMount
  // =========================================================================
  const mountLocal = VR_ARENA_PLACEMENT.roofMechMountLocal;
  const roofPedestalGroup = new THREE.Group();
  roofPedestalGroup.name = 'VrRoofHologramProjector';
  roofPedestalGroup.position.set(mountLocal.x, mountLocal.y - 0.5, mountLocal.z);
  arenaGroup.add(roofPedestalGroup);

  const pedParts: THREE.BufferGeometry[] = [];
  const pedLower = new THREE.CylinderGeometry(5.6, 6.2, 0.34, 24);
  scaleGeometryUvs(pedLower, 4.2, 0.5);
  pedLower.translate(0, 0.17, 0);
  pedParts.push(pedLower);
  const pedUpper = new THREE.CylinderGeometry(4.4, 4.9, 0.24, 24);
  scaleGeometryUvs(pedUpper, 3.4, 0.4);
  pedUpper.translate(0, 0.44, 0);
  pedParts.push(pedUpper);
  addStaticMesh(
    roofPedestalGroup,
    mergeSimpleGeometries(pedParts, true),
    darkTitaniumMat,
    'VrRoofProjectorBase',
  );

  // 投影レンズ発光リング（Y=0.58 で台座天面 Y=0.56 から 2cm 分離、15m 守護神機の足元外周を囲む径）
  const emitterRing = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(4.32, 0.085, 10, 48)),
    cyanNeonMat,
  );
  emitterRing.rotation.x = Math.PI * 0.5;
  emitterRing.position.y = 0.58;
  emitterRing.castShadow = false;
  roofPedestalGroup.add(emitterRing);

  const emitterDisk = new THREE.Mesh(
    trackGeo(new THREE.CircleGeometry(4.12, 36)),
    holoRingCyanMat,
  );
  emitterDisk.rotation.x = -Math.PI * 0.5;
  emitterDisk.position.y = 0.582;
  emitterDisk.castShadow = false;
  roofPedestalGroup.add(emitterDisk);

  // 屋上巨大回転立体ロゴリング＆多重シアンエネルギーリング（常設演出・GLB装着時は15m立像の外周へ自動拡張）
  const roofHaloGroup = new THREE.Group();
  roofHaloGroup.name = 'VrRoofEnergyHalos';
  roofHaloGroup.position.set(mountLocal.x, mountLocal.y + 4.3, mountLocal.z);
  arenaGroup.add(roofHaloGroup);

  const outerEnergyRing = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(6.3, 0.14, 10, 56)),
    holoRingBlueMat,
  );
  outerEnergyRing.rotation.set(0.32, 0, 0.24);
  outerEnergyRing.castShadow = false;
  roofHaloGroup.add(outerEnergyRing);

  const midLogoRing = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(4.85, 0.12, 10, 48)),
    holoRingCyanMat,
  );
  midLogoRing.rotation.set(-0.42, 0.3, -0.18);
  midLogoRing.castShadow = false;
  roofHaloGroup.add(midLogoRing);

  const innerOrbitRing = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(3.45, 0.085, 8, 40)),
    cyanNeonMat,
  );
  innerOrbitRing.rotation.set(Math.PI * 0.5 - 0.16, 0, 0);
  innerOrbitRing.castShadow = false;
  roofHaloGroup.add(innerOrbitRing);

  // 投影光柱コーン
  const holoBeamCone = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(4.1, 1.55, 8.2, 24, 1, true)),
    holoBeamMat,
  );
  holoBeamCone.position.set(mountLocal.x, mountLocal.y + 4.1, mountLocal.z);
  holoBeamCone.castShadow = false;
  arenaGroup.add(holoBeamCone);

  // 専用マウント `roofMechMount`（台座天面 mountLocal.y - 0.5 + 0.56 = mountLocal.y + 0.06 に厳密接地）
  const ROOF_PEDESTAL_TOP_Y = mountLocal.y + 0.06;
  // アリーナ正面・広場・受付側（-X 向き）を見下ろすための Y 回転（モデル正面 +Z → -X）
  const ROOF_MECH_FACING_YAW = -Math.PI * 0.5;
  const roofMechMount = new THREE.Group();
  roofMechMount.name = 'vrRoofMechMount';
  roofMechMount.position.set(mountLocal.x, ROOF_PEDESTAL_TOP_Y, mountLocal.z);
  arenaGroup.add(roofMechMount);

  // 未配置／ロード中フォールバック: スタイリッシュな多層幾何学サイバーコア＋回転エネルギーウィングホログラム
  const fallbackHoloGroup = new THREE.Group();
  fallbackHoloGroup.name = 'VrRoofFallbackCyberCore';
  fallbackHoloGroup.position.y = 4.2;
  roofMechMount.add(fallbackHoloGroup);

  const coreCrystalMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd8fcff,
      emissive: new THREE.Color(0x00e5ff),
      emissiveIntensity: 1.45,
      roughness: 0.12,
      metalness: 0.25,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );

  const coreCageMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x7ef9ff,
      wireframe: true,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );

  const cyberCoreInner = new THREE.Mesh(
    trackGeo(new THREE.OctahedronGeometry(1.38, 0)),
    coreCrystalMat,
  );
  cyberCoreInner.scale.set(1.0, 1.48, 1.0);
  cyberCoreInner.castShadow = false;
  fallbackHoloGroup.add(cyberCoreInner);

  const cyberCoreCage = new THREE.Mesh(
    trackGeo(new THREE.IcosahedronGeometry(2.05, 1)),
    coreCageMat,
  );
  cyberCoreCage.castShadow = false;
  fallbackHoloGroup.add(cyberCoreCage);

  // 6 枚の回転エネルギーウィングブレード（幾何学ホログラム翼）
  const wingArrayGroup = new THREE.Group();
  wingArrayGroup.name = 'VrRoofHoloEnergyWings';
  fallbackHoloGroup.add(wingArrayGroup);

  const sharedWingBladeGeo = trackGeo(createEnergyWingBladeGeometry());
  const wingBlades: THREE.Mesh[] = [];
  for (let w = 0; w < 6; w += 1) {
    const angle = (w / 6) * Math.PI * 2;
    const bladePivot = new THREE.Group();
    bladePivot.rotation.y = angle;
    const blade = new THREE.Mesh(
      sharedWingBladeGeo,
      w % 2 === 0 ? holoRingCyanMat : holoRingBlueMat,
    );
    blade.position.set(1.65, 0, 0);
    blade.rotation.z = 0.28;
    blade.castShadow = false;
    bladePivot.add(blade);
    wingArrayGroup.add(bladePivot);
    wingBlades.push(blade);
  }

  // GLB 差し替え管理（既定で zf_hero_mech_hq.glb 全高 15.0m を非同期配備）
  let loadedMechInstance: VrClonedModelInstance | null = null;
  let loadedMechGlbRoot: THREE.Object3D | null = null;
  let glbLoadToken = 0;
  let isDisposed = false;
  let latestNightFactorForMech = 0;

  const applyHeroMechLighting = (factor: number): void => {
    latestNightFactorForMech = clamp01(factor);
    if (!loadedMechInstance) return;
    const mats = loadedMechInstance.materials;
    for (let i = 0; i < mats.length; i += 1) {
      const rec = mats[i];
      // 元のシアン Emissive マップを活かし、朝・夕・夜で暗く沈まない発光＆環境反射へ調整
      rec.material.emissive.copy(rec.baseEmissive);
      rec.material.emissiveIntensity =
        rec.baseEmissiveIntensity * (0.95 + latestNightFactorForMech * 0.55);
      rec.material.envMapIntensity =
        Math.max(rec.baseEnvMapIntensity, 1.15) - latestNightFactorForMech * 0.08;
    }
  };

  const applyHeroMechFraming = (): void => {
    // 15.0m 守護神機の足元・翼と干渉しない位置・スケールへ回転ホログラムリングと光柱を最適化
    roofHaloGroup.position.set(mountLocal.x, ROOF_PEDESTAL_TOP_Y + 1.15, mountLocal.z);
    roofHaloGroup.scale.setScalar(1.52);
    holoBeamCone.scale.set(1.42, 1.0, 1.42);
  };

  const clearLoadedRoofMech = (): void => {
    if (loadedMechInstance) {
      loadedMechInstance.dispose();
      loadedMechInstance = null;
    }
    if (loadedMechGlbRoot) {
      roofMechMount.remove(loadedMechGlbRoot);
      disposeObjectSubtreeResources(loadedMechGlbRoot);
      loadedMechGlbRoot = null;
    }
  };

  const loadDefaultHeroMechGlb = async (): Promise<boolean> => {
    if (isDisposed) return false;
    const token = ++glbLoadToken;
    const instance = await createVrHeroMechModel();
    if (!instance) return false;
    if (isDisposed || token !== glbLoadToken) {
      instance.dispose();
      return false;
    }

    clearLoadedRoofMech();
    instance.root.name = 'VrRoofLoadedHeroMechGlb';
    instance.root.position.set(0, 0, 0);
    instance.root.rotation.set(0, ROOF_MECH_FACING_YAW, 0);
    roofMechMount.add(instance.root);
    loadedMechInstance = instance;

    fallbackHoloGroup.visible = false;
    applyHeroMechFraming();
    applyHeroMechLighting(latestNightFactorForMech);
    return true;
  };

  const loadOptionalRoofMechGlb = async (glbUrl: string): Promise<boolean> => {
    if (isDisposed || !glbUrl || glbUrl.trim().length === 0) return false;
    const token = ++glbLoadToken;
    try {
      const gltf = await getGltfLoader().loadAsync(glbUrl);
      if (isDisposed || token !== glbLoadToken) {
        disposeObjectSubtreeResources(gltf.scene);
        return false;
      }

      const mechScene = gltf.scene;
      sanitizeLoadedMechGlb(mechScene);

      // Box3 実測による全高 15.0m 正規化＆min.y = 0 接地＆X/Z 中央合わせ
      mechScene.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(mechScene);
      const mechWrapper = new THREE.Group();
      mechWrapper.name = 'VrRoofLoadedMechGlb';
      mechWrapper.rotation.y = ROOF_MECH_FACING_YAW;
      if (!box.isEmpty()) {
        const size = new THREE.Vector3();
        const center = new THREE.Vector3();
        box.getSize(size);
        box.getCenter(center);

        const scaleFactor = 15.0 / Math.max(0.01, size.y);
        const normGroup = new THREE.Group();
        normGroup.scale.setScalar(scaleFactor);
        normGroup.position.set(
          -center.x * scaleFactor,
          -box.min.y * scaleFactor,
          -center.z * scaleFactor,
        );
        normGroup.add(mechScene);
        mechWrapper.add(normGroup);
      } else {
        mechWrapper.add(mechScene);
      }

      clearLoadedRoofMech();
      fallbackHoloGroup.visible = false;
      applyHeroMechFraming();
      roofMechMount.add(mechWrapper);
      loadedMechGlbRoot = mechWrapper;
      return true;
    } catch (err) {
      console.warn('[vrArenaFacility] Optional roof mech GLB load failed, keeping hologram:', err);
      return false;
    }
  };

  if (options?.glbUrl) {
    void loadOptionalRoofMechGlb(options.glbUrl);
  } else {
    void loadDefaultHeroMechGlb();
  }

  // =========================================================================
  // 1-E. 上昇回転する光粒子（InstancedMesh 固定長 24、AdditiveBlending）
  // =========================================================================
  const PARTICLE_COUNT = 24;
  const particleGeo = trackGeo(new THREE.PlaneGeometry(0.48, 0.48));
  const particleMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: vrTex.softGlowMap,
      color: 0x9ef9ff,
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  const particleInst = new THREE.InstancedMesh(particleGeo, particleMat, PARTICLE_COUNT);
  particleInst.name = 'VrArenaRisingLightParticles';
  particleInst.castShadow = false;
  particleInst.receiveShadow = false;
  particleInst.frustumCulled = false;
  arenaGroup.add(particleInst);

  const particleSeeds: FloatingParticleSeed[] = [];
  for (let i = 0; i < PARTICLE_COUNT; i += 1) {
    const isRoof = i < 16;
    const ratio = (i % 16) / 16;
    particleSeeds.push({
      baseX: isRoof ? mountLocal.x : -12.4,
      baseY: isRoof ? mountLocal.y + 0.4 : 0.8,
      baseZ: isRoof ? mountLocal.z : ((i - 16) - 3.5) * 2.2,
      orbitRadius: isRoof ? 2.4 + (i % 4) * 1.15 : 1.1 + (i % 3) * 0.45,
      riseHeight: isRoof ? 8.4 : 9.2,
      speed: 0.16 + (i % 5) * 0.045,
      phase: ratio * Math.PI * 2,
      scale: isRoof ? 0.85 + (i % 3) * 0.35 : 0.7 + (i % 3) * 0.25,
    });
  }

  // =========================================================================
  // 1-F. プロムナード前 発光ボラード灯・シアンイルミネーション街路樹・光る案内サイン
  // =========================================================================
  // 既存 NPC (86.4,36.2), (85.8,48.4), (80.6,39.2), 受付 (93.3,42.0), ワープ (82.0,47.0) 非干渉配置
  const bollardCoords: ReadonlyArray<readonly [number, number]> = [
    [76.0, 44.2],
    [76.0, 57.6],
    [78.5, 25.4],
    [84.5, 25.4],
    [90.5, 25.4],
    [78.5, 57.2],
    [84.5, 57.2],
    [90.5, 57.2],
    [83.2, 33.4],
    [88.6, 35.2],
    [83.2, 51.4],
    [88.6, 49.4],
  ];

  const bollardBodyParts: THREE.BufferGeometry[] = [];
  const bBase = new THREE.CylinderGeometry(0.11, 0.14, 0.76, 10);
  bBase.translate(0, 0.38, 0);
  bollardBodyParts.push(bBase);
  const bCap = new THREE.CylinderGeometry(0.08, 0.11, 0.08, 10);
  bCap.translate(0, 0.96, 0);
  bollardBodyParts.push(bCap);
  const bollardBodyGeo = trackGeo(mergeSimpleGeometries(bollardBodyParts, true));

  const bollardGlowGeo = trackGeo(new THREE.CylinderGeometry(0.105, 0.105, 0.16, 10));
  bollardGlowGeo.translate(0, 0.84, 0);

  const bollardBodyInst = new THREE.InstancedMesh(bollardBodyGeo, darkTitaniumMat, bollardCoords.length);
  bollardBodyInst.name = 'VrPromenadeBollardBodies';
  bollardBodyInst.castShadow = false;
  bollardBodyInst.receiveShadow = false;
  bollardBodyInst.frustumCulled = false;

  const bollardGlowInst = new THREE.InstancedMesh(bollardGlowGeo, cyanNeonMat, bollardCoords.length);
  bollardGlowInst.name = 'VrPromenadeBollardLights';
  bollardGlowInst.castShadow = false;
  bollardGlowInst.receiveShadow = false;
  bollardGlowInst.frustumCulled = false;

  for (let i = 0; i < bollardCoords.length; i += 1) {
    const [bx, bz] = bollardCoords[i];
    initDummy.position.set(bx, topY, bz);
    initDummy.rotation.set(0, 0, 0);
    initDummy.scale.set(1, 1, 1);
    initDummy.updateMatrix();
    bollardBodyInst.setMatrixAt(i, initDummy.matrix);
    bollardGlowInst.setMatrixAt(i, initDummy.matrix);

    registerBoxCollider(
      `vr_arena_bollard_${i}`,
      bx,
      bz,
      0.34,
      0.34,
      topY,
      topY + 1.05,
      0,
    );
  }
  bollardBodyInst.instanceMatrix.needsUpdate = true;
  bollardGlowInst.instanceMatrix.needsUpdate = true;
  group.add(bollardBodyInst);
  group.add(bollardGlowInst);

  // シアンイルミネーション街路樹（InstancedMesh 3 DC: 幹＋樹冠＋シアン光輪）
  const treeCoords: ReadonlyArray<readonly [number, number, number]> = [
    [76.8, 24.4, 1.0],
    [82.8, 24.4, 1.08],
    [89.4, 24.4, 0.96],
    [80.8, 56.8, 1.04],
    [88.8, 56.8, 0.98],
    [119.2, 24.8, 1.12],
  ];

  const trunkParts: THREE.BufferGeometry[] = [];
  const planter = new THREE.CylinderGeometry(0.72, 0.82, 0.34, 12);
  planter.translate(0, 0.17, 0);
  trunkParts.push(planter);
  const trunkStem = new THREE.CylinderGeometry(0.14, 0.24, 2.65, 10);
  trunkStem.translate(0, 1.48, 0);
  trunkParts.push(trunkStem);
  const treeTrunkGeo = trackGeo(mergeSimpleGeometries(trunkParts, true));

  const canopyParts: THREE.BufferGeometry[] = [];
  const crownLow = new THREE.IcosahedronGeometry(1.22, 1);
  crownLow.scale(1.1, 0.78, 1.1);
  crownLow.translate(0, 3.15, 0);
  canopyParts.push(crownLow);
  const crownMid = new THREE.IcosahedronGeometry(0.95, 1);
  crownMid.scale(1.0, 0.85, 1.0);
  crownMid.translate(0.28, 3.82, -0.18);
  canopyParts.push(crownMid);
  const crownTop = new THREE.IcosahedronGeometry(0.78, 1);
  crownTop.translate(-0.22, 4.18, 0.22);
  canopyParts.push(crownTop);
  const treeCanopyGeo = trackGeo(mergeSimpleGeometries(canopyParts, true));

  const treeLedParts: THREE.BufferGeometry[] = [];
  const planterRing = new THREE.TorusGeometry(0.74, 0.032, 6, 20);
  planterRing.rotateX(Math.PI * 0.5);
  planterRing.translate(0, 0.36, 0);
  treeLedParts.push(planterRing);
  const trunkRing1 = new THREE.TorusGeometry(0.21, 0.024, 6, 16);
  trunkRing1.rotateX(Math.PI * 0.5);
  trunkRing1.translate(0, 1.35, 0);
  treeLedParts.push(trunkRing1);
  const trunkRing2 = new THREE.TorusGeometry(0.18, 0.024, 6, 16);
  trunkRing2.rotateX(Math.PI * 0.5);
  trunkRing2.translate(0, 2.05, 0);
  treeLedParts.push(trunkRing2);
  const crownHalo = new THREE.TorusGeometry(1.18, 0.028, 6, 24);
  crownHalo.rotateX(Math.PI * 0.5);
  crownHalo.translate(0, 3.18, 0);
  treeLedParts.push(crownHalo);
  const treeLedGeo = trackGeo(mergeSimpleGeometries(treeLedParts, true));

  const treeTrunkInst = new THREE.InstancedMesh(treeTrunkGeo, treeTrunkMat, treeCoords.length);
  treeTrunkInst.name = 'VrPromenadeTreeTrunks';
  treeTrunkInst.castShadow = false;
  treeTrunkInst.receiveShadow = false;
  treeTrunkInst.frustumCulled = false;

  const treeCanopyInst = new THREE.InstancedMesh(treeCanopyGeo, treeCanopyMat, treeCoords.length);
  treeCanopyInst.name = 'VrPromenadeTreeCanopies';
  treeCanopyInst.castShadow = false;
  treeCanopyInst.receiveShadow = false;
  treeCanopyInst.frustumCulled = false;

  const treeLedInst = new THREE.InstancedMesh(treeLedGeo, cyanNeonMat, treeCoords.length);
  treeLedInst.name = 'VrPromenadeTreeCyanLights';
  treeLedInst.castShadow = false;
  treeLedInst.receiveShadow = false;
  treeLedInst.frustumCulled = false;

  for (let i = 0; i < treeCoords.length; i += 1) {
    const [tx, tz, sc] = treeCoords[i];
    initDummy.position.set(tx, topY, tz);
    initDummy.rotation.set(0, i * 1.15, 0);
    initDummy.scale.setScalar(sc);
    initDummy.updateMatrix();
    treeTrunkInst.setMatrixAt(i, initDummy.matrix);
    treeCanopyInst.setMatrixAt(i, initDummy.matrix);
    treeLedInst.setMatrixAt(i, initDummy.matrix);

    registerBoxCollider(
      `vr_arena_tree_${i}`,
      tx,
      tz,
      1.32 * sc,
      1.32 * sc,
      topY,
      topY + 3.4,
      0,
    );
  }
  treeTrunkInst.instanceMatrix.needsUpdate = true;
  treeCanopyInst.instanceMatrix.needsUpdate = true;
  treeLedInst.instanceMatrix.needsUpdate = true;
  group.add(treeTrunkInst);
  group.add(treeCanopyInst);
  group.add(treeLedInst);

  // 光る案内サイン（サイバーガイドトーテム 2 基）
  const guideSignSpecs: ReadonlyArray<{
    readonly id: string;
    readonly x: number;
    readonly z: number;
    readonly yaw: number;
    readonly useLogo: boolean;
  }> = [
    { id: 'vr_arena_guide_sign_gate', x: 75.5, z: 44.3, yaw: -Math.PI * 0.5, useLogo: true },
    { id: 'vr_arena_guide_sign_plaza', x: 88.6, z: 32.8, yaw: -Math.PI * 0.38, useLogo: false },
  ];

  for (let i = 0; i < guideSignSpecs.length; i += 1) {
    const sp = guideSignSpecs[i];
    const totem = new THREE.Group();
    totem.name = `VrGuideTotem_${i}`;
    totem.position.set(sp.x, topY, sp.z);
    totem.rotation.y = sp.yaw;
    group.add(totem);

    const totemBase = new THREE.Mesh(
      trackGeo(scaleGeometryUvs(new THREE.BoxGeometry(1.38, 0.2, 0.44), 0.7, 0.2)),
      darkTitaniumMat,
    );
    totemBase.position.y = 0.1;
    totemBase.castShadow = false;
    totem.add(totemBase);

    const totemBody = new THREE.Mesh(
      trackGeo(scaleGeometryUvs(new THREE.BoxGeometry(1.18, 2.38, 0.24), 0.7, 1.4)),
      pearlPanelMat,
    );
    totemBody.position.y = 1.38;
    totemBody.castShadow = false;
    totem.add(totemBody);

    const sideLedL = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.05, 2.36, 0.28)), cyanNeonMat);
    sideLedL.position.set(-0.61, 1.38, 0);
    sideLedL.castShadow = false;
    totem.add(sideLedL);

    const sideLedR = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.05, 2.36, 0.28)), cyanNeonMat);
    sideLedR.position.set(0.61, 1.38, 0);
    sideLedR.castShadow = false;
    totem.add(sideLedR);

    // 表裏スクリーン（本体表面 z=±0.12 から 3cm 分離）
    const screenMat = sp.useLogo ? logoSignMat : holoMonitorMat;
    const screenF = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(1.04, 1.56)), screenMat);
    screenF.position.set(0, 1.56, 0.152);
    screenF.castShadow = false;
    totem.add(screenF);

    const screenB = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(1.04, 1.56)), screenMat);
    screenB.position.set(0, 1.56, -0.152);
    screenB.rotation.y = Math.PI;
    screenB.castShadow = false;
    totem.add(screenB);

    registerBoxCollider(sp.id, sp.x, sp.z, 1.42, 0.48, topY, topY + 2.65, sp.yaw);
  }

  // =========================================================================
  // 1-G. 夜間ライティング連動 ＆ 毎フレームゼロアロケーション更新
  // =========================================================================
  let nightFactor = 0;
  let elapsedSec = 0;
  const particleScratch = new THREE.Object3D();

  const applyNightFactor = (factor: number): void => {
    nightFactor = clamp01(factor);
    pearlPanelMat.emissiveIntensity = 0.35 + nightFactor * 0.72;
    cleanFloorMat.emissiveIntensity = 0.48 + nightFactor * 0.65;
    labWallMat.emissiveIntensity = 0.48 + nightFactor * 0.68;
    cyanNeonMat.emissiveIntensity = 1.05 + nightFactor * 1.15;
    cobaltNeonMat.emissiveIntensity = 0.95 + nightFactor * 1.1;
    warmCoveMat.emissiveIntensity = 0.78 + nightFactor * 0.85;
    logoSignMat.emissiveIntensity = 0.72 + nightFactor * 0.58;
    bigVisionMat.emissiveIntensity = 0.68 + nightFactor * 0.52;
    holoMonitorMat.emissiveIntensity = 0.82 + nightFactor * 0.56;
    holoRingCyanMat.emissiveIntensity = 1.2 + nightFactor * 0.95;
    holoRingBlueMat.emissiveIntensity = 1.1 + nightFactor * 0.9;
    coreCrystalMat.emissiveIntensity = 1.3 + nightFactor * 0.95;
    holoBeamMat.opacity = 0.14 + nightFactor * 0.18;
    particleMat.opacity = 0.64 + nightFactor * 0.32;
    treeCanopyMat.emissiveIntensity = 0.15 + nightFactor * 0.48;
    applyHeroMechLighting(nightFactor);
  };
  applyNightFactor(0);

  const updateParticles = (t: number): void => {
    for (let i = 0; i < PARTICLE_COUNT; i += 1) {
      const seed = particleSeeds[i];
      const progress = (t * seed.speed + seed.phase / (Math.PI * 2)) % 1.0;
      const angle = seed.phase + t * (0.65 + seed.speed * 1.4);
      const radius = seed.orbitRadius * (0.85 + 0.2 * Math.sin(progress * Math.PI));
      const px = seed.baseX + Math.cos(angle) * radius;
      const py = seed.baseY + progress * seed.riseHeight;
      const pz = seed.baseZ + Math.sin(angle) * radius;
      const fade = Math.sin(progress * Math.PI);
      const sc = seed.scale * (0.35 + fade * 0.85);

      particleScratch.position.set(px, py, pz);
      particleScratch.rotation.set(0, -angle, t * 0.9 + seed.phase);
      particleScratch.scale.setScalar(sc);
      particleScratch.updateMatrix();
      particleInst.setMatrixAt(i, particleScratch.matrix);
    }
    particleInst.instanceMatrix.needsUpdate = true;
  };
  updateParticles(0);

  return {
    group,
    roofMechMount,
    loadOptionalRoofMechGlb,
    setNightFactor: applyNightFactor,
    update: (dt: number) => {
      if (isDisposed || !group.visible) return;
      const safeDt = Math.min(0.05, Math.max(0, dt));
      elapsedSec += safeDt;

      // 屋上巨大回転ロゴリング＆エネルギーリング
      outerEnergyRing.rotation.y += safeDt * 0.36;
      outerEnergyRing.rotation.z = 0.24 + Math.sin(elapsedSec * 0.7) * 0.08;
      midLogoRing.rotation.y -= safeDt * 0.54;
      midLogoRing.rotation.x = -0.42 + Math.cos(elapsedSec * 0.9) * 0.1;
      innerOrbitRing.rotation.z += safeDt * 0.82;

      // フォールバックホログラム・サイバーコア＆エネルギーウィング駆動
      if (fallbackHoloGroup.visible) {
        fallbackHoloGroup.position.y = 4.2 + Math.sin(elapsedSec * 1.45) * 0.36;
        cyberCoreInner.rotation.y += safeDt * 0.78;
        cyberCoreCage.rotation.y -= safeDt * 0.42;
        cyberCoreCage.rotation.x = Math.sin(elapsedSec * 0.65) * 0.22;
        wingArrayGroup.rotation.y += safeDt * 0.48;
        for (let w = 0; w < wingBlades.length; w += 1) {
          wingBlades[w].rotation.z = 0.28 + Math.sin(elapsedSec * 2.1 + w * 1.05) * 0.11;
        }
      } else if (loadedMechInstance) {
        // 守護神機 GLB のシアン Emissive を朝・夕・夜で沈まない強度で穏やかに呼吸させる
        const mechPulse = 0.94 + Math.sin(elapsedSec * 2.1) * 0.06;
        const mechMult = (0.95 + nightFactor * 0.55) * mechPulse;
        const mats = loadedMechInstance.materials;
        for (let i = 0; i < mats.length; i += 1) {
          mats[i].material.emissiveIntensity = mats[i].baseEmissiveIntensity * mechMult;
        }
      }

      // ショールーム VR ダイブポッド 4 基の回転リング
      for (let i = 0; i < podOuterRings.length; i += 1) {
        const dir = i % 2 === 0 ? 1 : -1;
        podOuterRings[i].rotation.y += safeDt * 0.85 * dir;
        podInnerRings[i].rotation.y -= safeDt * 1.25 * dir;
      }

      // 呼吸するネオンパルス（夜間ほど存在感アップ）
      const pulse = 0.92 + Math.sin(elapsedSec * 2.6) * 0.08;
      holoRingCyanMat.emissiveIntensity = (1.2 + nightFactor * 0.95) * pulse;

      // 上昇回転光粒子（ゼロアロケーション）
      updateParticles(elapsedSec);
    },
    dispose: () => {
      if (isDisposed) return;
      isDisposed = true;
      glbLoadToken += 1;

      collisionWorld.removeWalkableSurface(deckWalkableId);
      registry.dispose();

      clearLoadedRoofMech();

      group.parent?.remove(group);
      for (let i = 0; i < ownedGeos.length; i += 1) {
        ownedGeos[i].dispose();
      }
      for (let i = 0; i < ownedMats.length; i += 1) {
        ownedMats[i].dispose();
      }
    },
  };
}

// ===========================================================================
// 2. 元の街・さくら中央駅前 サイバー告知ボード（竹芝 VR アリーナ宣伝）
// ===========================================================================
export function createCityVrPromoBoard(
  parent: THREE.Object3D,
  collisionWorld: CollisionWorld,
  maxAnisotropy: number,
): CityVrPromoBoardHandle {
  const vrTex = getOrCreateVrPbrTextures(maxAnisotropy);
  const spec = VR_ARENA_PLACEMENT.cityPromoBoard;

  const group = new THREE.Group();
  group.name = 'CityZeroFrontierPromoBoard';

  const registry = new PlacementRegistry(collisionWorld);
  const ownedGeos: THREE.BufferGeometry[] = [];
  const ownedMats: THREE.Material[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    ownedGeos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    ownedMats.push(m);
    return m;
  };

  const pearlBodyMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: vrTex.pearlPanelMap,
      roughnessMap: vrTex.pearlPanelRoughnessMap,
      bumpMap: vrTex.pearlPanelBumpMap,
      bumpScale: 0.018,
      emissive: new THREE.Color(0x38e8ff),
      emissiveMap: vrTex.pearlPanelEmissiveMap,
      emissiveIntensity: 0.42,
      roughness: 0.82,
      metalness: 0.32,
      envMapIntensity: 0.92,
    }),
  );

  const titaniumFrameMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x223347,
      map: vrTex.pearlPanelMap,
      roughnessMap: vrTex.pearlPanelRoughnessMap,
      bumpMap: vrTex.pearlPanelBumpMap,
      bumpScale: 0.016,
      roughness: 0.65,
      metalness: 0.72,
      envMapIntensity: 0.96,
    }),
  );

  const cyanTrimMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x9ef7ff,
      emissive: new THREE.Color(0x00e5ff),
      emissiveIntensity: 1.05,
      roughness: 0.2,
      metalness: 0.14,
    }),
  );

  const promoScreenMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: vrTex.cityPromoBoardMap,
      emissive: new THREE.Color(0xffffff),
      emissiveMap: vrTex.cityPromoBoardEmissiveMap,
      emissiveIntensity: 0.72,
      roughness: 0.22,
      metalness: 0.06,
      envMapIntensity: 0.85,
    }),
  );

  const crownHoloMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xb4faff,
      emissive: new THREE.Color(0x00e5ff),
      emissiveIntensity: 1.25,
      roughness: 0.16,
      metalness: 0.15,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );

  // 洗練された面取り台座＋2本流線型ウイング脚（ExtrudeGeometry）
  const plinthGeo = trackGeo(
    scaleGeometryUvs(new THREE.BoxGeometry(3.48, 0.3, 0.66), 1.4, 0.2),
  );
  const plinth = new THREE.Mesh(plinthGeo, titaniumFrameMat);
  plinth.position.set(0, 0.15, 0);
  plinth.castShadow = false;
  plinth.receiveShadow = true;
  group.add(plinth);

  const plinthLed = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(3.52, 0.045, 0.7)),
    cyanTrimMat,
  );
  plinthLed.position.set(0, 0.325, 0);
  plinthLed.castShadow = false;
  group.add(plinthLed);

  const legGeo = trackGeo(createPromoWingLegGeometry());
  const leftLeg = new THREE.Mesh(legGeo, pearlBodyMat);
  leftLeg.position.set(-1.18, 0.3, 0);
  leftLeg.castShadow = false;
  group.add(leftLeg);

  const rightLeg = new THREE.Mesh(legGeo, pearlBodyMat);
  rightLeg.position.set(1.18, 0.3, 0);
  rightLeg.scale.x = -1;
  rightLeg.castShadow = false;
  group.add(rightLeg);

  // メインサイバーボード筐体（幅 3.52m × 高 1.96m）
  const boardChassis = new THREE.Mesh(
    trackGeo(scaleGeometryUvs(new THREE.BoxGeometry(3.52, 1.96, 0.34), 1.8, 1.0)),
    titaniumFrameMat,
  );
  boardChassis.position.set(0, 2.74, 0);
  boardChassis.castShadow = false;
  group.add(boardChassis);

  // 上下シアン発光トリムバー
  const topTrim = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.62, 0.08, 0.4)), cyanTrimMat);
  topTrim.position.set(0, 3.76, 0);
  topTrim.castShadow = false;
  group.add(topTrim);

  const botTrim = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.62, 0.08, 0.4)), cyanTrimMat);
  botTrim.position.set(0, 1.72, 0);
  botTrim.castShadow = false;
  group.add(botTrim);

  // 頂部サイバーホログラム・クラウンリング
  const crownArc = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.68, 0.032, 8, 28, Math.PI)),
    crownHoloMat,
  );
  crownArc.position.set(0, 3.84, 0);
  crownArc.castShadow = false;
  group.add(crownArc);

  const crownOrb = new THREE.Mesh(
    trackGeo(new THREE.OctahedronGeometry(0.15, 0)),
    crownHoloMat,
  );
  crownOrb.position.set(0, 4.18, 0);
  crownOrb.castShadow = false;
  group.add(crownOrb);

  // 両面高精細告知スクリーン（筐体前面 z=±0.17 から 3.2cm 分離し Z-fighting 完全ゼロ）
  const screenGeo = trackGeo(new THREE.PlaneGeometry(3.32, 1.66));
  const frontScreen = new THREE.Mesh(screenGeo, promoScreenMat);
  frontScreen.position.set(0, 2.74, 0.202);
  frontScreen.castShadow = false;
  group.add(frontScreen);

  const backScreen = new THREE.Mesh(screenGeo, promoScreenMat);
  backScreen.position.set(0, 2.74, -0.202);
  backScreen.rotation.y = Math.PI;
  backScreen.castShadow = false;
  group.add(backScreen);

  // 共通配置ヘルパーで 9 点接地＋OBB コライダー登録
  registry.placeGroundedObject({
    object: group,
    parent,
    sampleGroundY: (gx, gz) => Math.max(0.002, collisionWorld.getGroundHeight(gx, gz)),
    x: spec.x,
    z: spec.z,
    halfW: spec.halfW,
    halfD: spec.halfD,
    yawRad: spec.yaw,
    grounding: { embedDepth: 0.02 },
    collider: {
      kind: 'box',
      id: spec.colliderId,
      halfW: spec.halfW,
      halfH: spec.halfH,
      halfD: spec.halfD,
      yawRad: spec.yaw,
    },
  });

  let nightFactor = 0;
  let elapsedSec = 0;

  const applyNightFactor = (factor: number): void => {
    nightFactor = clamp01(factor);
    pearlBodyMat.emissiveIntensity = 0.35 + nightFactor * 0.6;
    promoScreenMat.emissiveIntensity = 0.68 + nightFactor * 0.52;
    cyanTrimMat.emissiveIntensity = 0.95 + nightFactor * 1.05;
    crownHoloMat.emissiveIntensity = 1.15 + nightFactor * 0.95;
  };
  applyNightFactor(0);

  return {
    group,
    setNightFactor: applyNightFactor,
    update: (dt: number, isCityActive: boolean) => {
      if (!isCityActive || !group.visible) return;
      const safeDt = Math.min(0.05, Math.max(0, dt));
      elapsedSec += safeDt;

      // ゼロアロケーション発光パルス＆ホログラムオーブ回転
      const pulse = 0.88 + Math.sin(elapsedSec * 2.8) * 0.12;
      cyanTrimMat.emissiveIntensity = (0.95 + nightFactor * 1.05) * pulse;
      crownHoloMat.emissiveIntensity = (1.15 + nightFactor * 0.95) * (0.9 + Math.cos(elapsedSec * 2.2) * 0.1);
      crownOrb.rotation.y += safeDt * 1.35;
      crownOrb.position.y = 4.18 + Math.sin(elapsedSec * 2.5) * 0.055;
    },
    dispose: () => {
      registry.dispose();
      for (let i = 0; i < ownedGeos.length; i += 1) {
        ownedGeos[i].dispose();
      }
      for (let i = 0; i < ownedMats.length; i += 1) {
        ownedMats[i].dispose();
      }
    },
  };
}
