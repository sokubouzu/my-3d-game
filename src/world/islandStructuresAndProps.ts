import * as THREE from 'three';
import type { CollisionWorld } from './collisionWorld';
import { applySharedMetalPbr, mergeSimpleGeometries } from './infraGeometry';
import type { SharedPbrTexturePack } from './sharedPbrTextures';
import {
  createCoastalShrubClusterGeometry,
  createRealisticPalmCanopyGeometry,
  createRealisticPalmTrunkGeometry,
} from './takeshibaBaysideFloraAndProps';
import { createSharedPalmAndShrubTextures } from './takeshibaBaysideTextures';
import {
  buildRealisticInstancedTrees,
  type VegetationTreePlacement,
} from './vegetationSystem';
import {
  ISLAND_DECK_RECT,
  ISLAND_DECK_TOP_Y,
  ISLAND_INFO_CENTER_LAYOUT,
  ISLAND_INFO_CENTER_RECT,
  ISLAND_LANTERNS,
  ISLAND_LIGHTHOUSE_LAYOUT,
  ISLAND_LIGHTHOUSE_POS,
  ISLAND_MAP_BOARD_POS,
  ISLAND_PIER_RECT,
  ISLAND_PIER_SLOPE_SPEC,
  ISLAND_PIER_Y,
  ISLAND_SHORE_CLAMP_MARGIN_M,
  ISLAND_TREES,
  ISLAND_WATER_Y,
  getIslandPierSlopeStartY,
  getIslandShoreRadiusAtAngle,
  sampleIslandGroundY,
} from './islandAreaConfig';
import type { IslandTextureBundle } from './islandTextures';

export interface IslandStructuresHandle {
  readonly group: THREE.Group;
  readonly update: (dt: number) => void;
  readonly setNightFactor: (factor: number) => void;
  readonly dispose: () => void;
}

function makeAtlasPlane(
  w: number,
  h: number,
  u0: number,
  v0: number,
  u1: number,
  v1: number,
): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(w, h);
  const uv = g.attributes.uv;
  uv.setXY(0, u0, v1);
  uv.setXY(1, u1, v1);
  uv.setXY(2, u0, v0);
  uv.setXY(3, u1, v0);
  uv.needsUpdate = true;
  return g;
}

function createWarmHaloTexture(): THREE.CanvasTexture {
  const size = 64;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(32, 32, 1, 32, 32, 30);
    g.addColorStop(0.0, 'rgba(255, 232, 168, 0.95)');
    g.addColorStop(0.45, 'rgba(255, 192, 92, 0.42)');
    g.addColorStop(1.0, 'rgba(255, 160, 60, 0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function addBoxPart(
  parent: THREE.Object3D,
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  mat: THREE.Material,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  rx = 0,
  ry = 0,
  rz = 0,
): THREE.Mesh {
  const geo = trackGeo(new THREE.BoxGeometry(w, h, d));
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x, y, z);
  mesh.rotation.set(rx, ry, rz);
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function registerWallSegmentObb(
  cw: CollisionWorld,
  id: string,
  x0: number,
  z0: number,
  x1: number,
  z1: number,
  thickness: number,
  minY: number,
  maxY: number,
): void {
  const dx = x1 - x0;
  const dz = z1 - z0;
  const len = Math.hypot(dx, dz);
  if (len < 0.05) return;
  const cx = (x0 + x1) * 0.5;
  const cz = (z0 + z1) * 0.5;
  const rotY = Math.atan2(dx, dz);
  cw.upsertCollider(id, cx, cz, thickness, len, rotY, minY, maxY);
}

/**
 * PHASE 6-ISLAND1a: しおかぜじまの主要構造物（木造桟橋・ガラス開放案内所・しおかぜ灯台＆高台展望デッキ・
 * 海賊の入り江小物・共有リアルヤシ/広葉樹/低木・海岸線安全境界 OBB・接地 AO）を構築する。
 */
export function buildIslandStructuresAndProps(
  parent: THREE.Group,
  collisionWorld: CollisionWorld,
  maxAnisotropy: number,
  texBundle: IslandTextureBundle,
  sharedPbr: SharedPbrTexturePack | undefined,
): IslandStructuresHandle {
  const group = new THREE.Group();
  group.name = 'IslandStructuresAndProps';
  parent.add(group);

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

  const nightEmissives: Array<{
    mat: THREE.MeshStandardMaterial;
    day: number;
    night: number;
  }> = [];

  // 共有マテリアル群（全 PBR テクスチャ付き・ベタ塗りゼロ）
  const woodMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: texBundle.weatheredWood.map,
      normalMap: texBundle.weatheredWood.normalMap,
      normalScale: new THREE.Vector2(1.0, 1.0),
      roughnessMap: sharedPbr?.groundSurfaceRoughnessMap ?? null,
      roughness: 0.86,
      metalness: 0.0,
      envMapIntensity: 0.78,
    }),
  );
  const darkWoodMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: texBundle.weatheredWood.map,
      normalMap: texBundle.weatheredWood.normalMap,
      color: 0x7c5c43,
      roughness: 0.88,
      metalness: 0.0,
      envMapIntensity: 0.72,
    }),
  );
  const stoneMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: texBundle.dressedStone.map,
      normalMap: texBundle.dressedStone.normalMap,
      normalScale: new THREE.Vector2(1.15, 1.15),
      roughnessMap: sharedPbr?.groundSurfaceRoughnessMap ?? null,
      roughness: 0.9,
      metalness: 0.0,
      envMapIntensity: 0.75,
    }),
  );
  const plasterMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: texBundle.lighthousePlaster.map,
      normalMap: texBundle.lighthousePlaster.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughness: 0.84,
      metalness: 0.0,
      envMapIntensity: 0.8,
    }),
  );
  const redAccentMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xb91c1c,
      normalMap: sharedPbr?.archConcreteNormalMap ?? null,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughness: 0.54,
      metalness: 0.08,
      envMapIntensity: 0.84,
    }),
  );
  const navyRoofMat = trackMat(
    applySharedMetalPbr(
      new THREE.MeshStandardMaterial({
        color: 0x1e3a5f,
        normalMap: sharedPbr?.galvanizedMetalNormalMap ?? null,
        roughnessMap: sharedPbr?.galvanizedMetalRoughnessMap ?? null,
        roughness: 0.48,
        metalness: 0.35,
        envMapIntensity: 0.85,
      }),
      sharedPbr,
    ),
  );
  const ironMat = trackMat(
    applySharedMetalPbr(
      new THREE.MeshStandardMaterial({
        color: 0x2a313a,
        normalMap: sharedPbr?.galvanizedMetalNormalMap ?? null,
        roughnessMap: sharedPbr?.galvanizedMetalRoughnessMap ?? null,
        roughness: 0.46,
        metalness: 0.65,
        envMapIntensity: 0.86,
      }),
      sharedPbr,
    ),
  );
  const brassMat = trackMat(
    applySharedMetalPbr(
      new THREE.MeshStandardMaterial({
        color: 0xc29542,
        normalMap: sharedPbr?.galvanizedMetalNormalMap ?? null,
        roughnessMap: sharedPbr?.galvanizedMetalRoughnessMap ?? null,
        roughness: 0.34,
        metalness: 0.78,
        envMapIntensity: 0.9,
      }),
      sharedPbr,
    ),
  );
  const glassMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xbae6fd,
      roughness: 0.14,
      metalness: 0.12,
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
      envMapIntensity: 0.92,
      side: THREE.DoubleSide,
    }),
  );
  const ropeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xb59b6d,
      normalMap: texBundle.coralSand.normalMap,
      roughness: 0.95,
      metalness: 0.0,
    }),
  );
  const lifebuoyWhiteMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      normalMap: sharedPbr?.archConcreteNormalMap ?? null,
      normalScale: new THREE.Vector2(0.35, 0.35),
      roughness: 0.48,
      metalness: 0.0,
    }),
  );
  const lanternGlassMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfff3c4,
      emissive: 0xffb347,
      emissiveIntensity: 0.25,
      roughness: 0.22,
      metalness: 0.0,
    }),
  );
  nightEmissives.push({ mat: lanternGlassMat, day: 0.25, night: 2.2 });

  const infoInteriorGlowMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfffbeb,
      emissive: 0xfcd34d,
      emissiveIntensity: 0.22,
      roughness: 0.6,
    }),
  );
  nightEmissives.push({ mat: infoInteriorGlowMat, day: 0.22, night: 1.5 });

  const signMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: texBundle.islandSignAtlas,
      roughness: 0.46,
      metalness: 0.04,
      envMapIntensity: 0.82,
    }),
  );

  const mapBoardMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: texBundle.islandMapBoardTex,
      roughness: 0.44,
      metalness: 0.04,
      envMapIntensity: 0.82,
    }),
  );

  // =========================================================================
  // 1. 南西：木造桟橋＆係船柱・杭・救命浮き輪（FIX-ISLAND1a: 全側面・端面の同一平面重なりを解消）
  // =========================================================================
  const pierGroup = new THREE.Group();
  pierGroup.name = 'IslandWoodenPier';
  group.add(pierGroup);

  const pW = ISLAND_PIER_RECT.maxX - ISLAND_PIER_RECT.minX;
  const pD = ISLAND_PIER_RECT.maxZ - ISLAND_PIER_RECT.minZ;
  const pCx = (ISLAND_PIER_RECT.minX + ISLAND_PIER_RECT.maxX) * 0.5;
  const pCz = (ISLAND_PIER_RECT.minZ + ISLAND_PIER_RECT.maxZ) * 0.5;

  // 甲板（X∈[-39.68, -28.32], Y∈[0.30, 0.55], Z∈[34.04, 55.96]：縁ビーム/端板と2〜6cmオフセット）
  addBoxPart(pierGroup, pW - 0.64, 0.25, pD - 0.08, pCx, ISLAND_PIER_Y - 0.125, pCz, woodMat, trackGeo);
  // FIX-NPC1-POLISH: 陸上接続スロープ板（見た目上面を ISLAND_PIER_SLOPE_SPEC と 0mm 一致させ、Z=33.82 止めで北端キャップ Z=33.86 と4cm分離）
  const slopeMinZ = ISLAND_PIER_SLOPE_SPEC.minZ;
  const slopeMaxZ = ISLAND_PIER_SLOPE_SPEC.maxZ;
  const slopeLen = slopeMaxZ - slopeMinZ;
  const slopeW = ISLAND_PIER_SLOPE_SPEC.maxX - ISLAND_PIER_SLOPE_SPEC.minX;
  const slopeStartY = getIslandPierSlopeStartY();
  const slopeEndY = ISLAND_PIER_SLOPE_SPEC.endY;
  const slopeThick = ISLAND_PIER_SLOPE_SPEC.thickness;
  const slopeHalfH = slopeThick * 0.5;
  const slopePitch = Math.atan2(slopeStartY - slopeEndY, slopeLen);
  addBoxPart(
    pierGroup,
    slopeW,
    slopeThick,
    slopeLen,
    pCx,
    (slopeStartY + slopeEndY) * 0.5 - slopeHalfH * Math.cos(slopePitch),
    (slopeMinZ + slopeMaxZ) * 0.5 - slopeHalfH * Math.sin(slopePitch),
    woodMat,
    trackGeo,
    slopePitch,
  );
  // スロープ歩行面＋北端キャップ継ぎ目ブリッジを CollisionWorld へ登録（最大 -28.3cm の足元めり込みを根治）
  collisionWorld.upsertWalkableSurface(
    'island_pier_slope_walkable',
    pCx,
    (slopeMinZ + slopeMaxZ) * 0.5,
    slopeW,
    slopeLen,
    0,
    'localZ',
    slopeStartY,
    slopeEndY,
    false,
  );
  collisionWorld.upsertWalkableSurface(
    'island_pier_slope_seam_walkable',
    pCx,
    (slopeMaxZ + ISLAND_PIER_RECT.minZ) * 0.5,
    slopeW,
    ISLAND_PIER_RECT.minZ - slopeMaxZ + 0.08,
    0,
    'none',
    ISLAND_PIER_Y,
    ISLAND_PIER_Y,
    false,
  );
  // 桟橋左右縁ビーム（X: 外縁から2cm突出、Y∈[0.27, 0.58]、Z∈[33.98, 56.02] で甲板と完全非同一平面）
  addBoxPart(pierGroup, 0.36, 0.31, pD + 0.04, ISLAND_PIER_RECT.minX + 0.16, 0.425, pCz, darkWoodMat, trackGeo);
  addBoxPart(pierGroup, 0.36, 0.31, pD + 0.04, ISLAND_PIER_RECT.maxX - 0.16, 0.425, pCz, darkWoodMat, trackGeo);
  // 桟橋南北端キャップ（上面 Y=0.55m で甲板と面一、Z=33.94 / 56.06 で甲板と2cm分離してZファイティングゼロ）
  addBoxPart(pierGroup, pW - 0.72, 0.27, 0.16, pCx, ISLAND_PIER_Y - 0.135, ISLAND_PIER_RECT.minZ - 0.06, darkWoodMat, trackGeo);
  addBoxPart(pierGroup, pW - 0.72, 0.27, 0.16, pCx, ISLAND_PIER_Y - 0.135, ISLAND_PIER_RECT.maxZ + 0.06, darkWoodMat, trackGeo);

  // 海底杭（InstancedMesh 1 DC：上端 Y=+0.28m で甲板下面 Y=+0.30m より下に収め突き抜け・Zファイティング根絶）
  const pilingPositions: Array<{ x: number; z: number; h: number }> = [];
  for (let z = 35.5; z <= 55.2; z += 4.9) {
    pilingPositions.push({ x: ISLAND_PIER_RECT.minX + 0.72, z, h: 3.6 });
    pilingPositions.push({ x: pCx, z, h: 3.6 });
    pilingPositions.push({ x: ISLAND_PIER_RECT.maxX - 0.72, z, h: 3.6 });
  }
  const pilingGeo = trackGeo(new THREE.CylinderGeometry(0.28, 0.31, 1, 8));
  const pilingInst = new THREE.InstancedMesh(pilingGeo, darkWoodMat, pilingPositions.length);
  pilingInst.name = 'IslandPierPilings';
  pilingInst.receiveShadow = true;
  const dummy = new THREE.Object3D();
  for (let i = 0; i < pilingPositions.length; i += 1) {
    const p = pilingPositions[i];
    dummy.position.set(p.x, -1.52, p.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, p.h, 1);
    dummy.updateMatrix();
    pilingInst.setMatrixAt(i, dummy.matrix);
  }
  pilingInst.instanceMatrix.needsUpdate = true;
  pierGroup.add(pilingInst);

  // 桟橋手すり柱＆横レール＋ロープ（西辺・東辺・先端は中央開放・角柱/角レール重複を排除）
  const buildPierRail = (
    id: string,
    x0: number,
    z0: number,
    x1: number,
    z1: number,
    opts?: {
      skipStartPost?: boolean;
      skipEndPost?: boolean;
      trimStart?: number;
      trimEnd?: number;
    },
  ) => {
    const fullLen = Math.hypot(x1 - x0, z1 - z0);
    const dirX = (x1 - x0) / Math.max(1e-5, fullLen);
    const dirZ = (z1 - z0) / Math.max(1e-5, fullLen);
    const trimS = opts?.trimStart ?? 0;
    const trimE = opts?.trimEnd ?? 0;
    const rx0 = x0 + dirX * trimS;
    const rz0 = z0 + dirZ * trimS;
    const rx1 = x1 - dirX * trimE;
    const rz1 = z1 - dirZ * trimE;
    const railLen = Math.hypot(rx1 - rx0, rz1 - rz0);
    const cx = (rx0 + rx1) * 0.5;
    const cz = (rz0 + rz1) * 0.5;
    const ry = Math.atan2(rx1 - rx0, rz1 - rz0);
    const postCount = Math.max(2, Math.floor(fullLen / 2.8) + 1);
    for (let i = 0; i < postCount; i += 1) {
      if (i === 0 && opts?.skipStartPost) continue;
      if (i === postCount - 1 && opts?.skipEndPost) continue;
      const t = i / (postCount - 1);
      const px = x0 + (x1 - x0) * t;
      const pz = z0 + (z1 - z0) * t;
      addBoxPart(pierGroup, 0.16, 1.04, 0.16, px, ISLAND_PIER_Y + 0.53, pz, darkWoodMat, trackGeo);
    }
    addBoxPart(pierGroup, 0.12, 0.09, railLen, cx, ISLAND_PIER_Y + 0.96, cz, woodMat, trackGeo, 0, ry, 0);
    addBoxPart(pierGroup, 0.07, 0.07, railLen, cx, ISLAND_PIER_Y + 0.5, cz, ropeMat, trackGeo, 0, ry, 0);
    registerWallSegmentObb(
      collisionWorld,
      id,
      x0,
      z0,
      x1,
      z1,
      0.34,
      ISLAND_PIER_Y - 0.3,
      ISLAND_PIER_Y + 1.5,
    );
  };
  buildPierRail('island_pier_rail_w', ISLAND_PIER_RECT.minX + 0.25, 34.4, ISLAND_PIER_RECT.minX + 0.25, 55.6);
  buildPierRail('island_pier_rail_e', ISLAND_PIER_RECT.maxX - 0.25, 34.4, ISLAND_PIER_RECT.maxX - 0.25, 55.6);
  buildPierRail('island_pier_rail_tip_w', ISLAND_PIER_RECT.minX + 0.25, 55.6, -36.5, 55.6, {
    skipStartPost: true,
    trimStart: 0.1,
  });
  buildPierRail('island_pier_rail_tip_e', -31.5, 55.6, ISLAND_PIER_RECT.maxX - 0.25, 55.6, {
    skipEndPost: true,
    trimEnd: 0.1,
  });
  // FIX-ISLAND1a-2: 桟橋付け根スロープ脇の海転落隙間封鎖（東側は Z<31.2 の乾いた広場へ完全開放）
  buildPierRail('island_pier_ramp_rail_w', ISLAND_PIER_RECT.minX + 0.25, 25.6, ISLAND_PIER_RECT.minX + 0.25, 34.4, {
    skipEndPost: true,
    trimEnd: 0.08,
  });
  buildPierRail('island_pier_ramp_rail_e', ISLAND_PIER_RECT.maxX - 0.25, 31.2, ISLAND_PIER_RECT.maxX - 0.25, 34.4, {
    skipEndPost: true,
    trimEnd: 0.08,
  });
  // 桟橋先端の乗船開口部は見た目を保ったまま水際落下防止 OBB で封鎖（乗船範囲 5.5m には非干渉）
  registerWallSegmentObb(
    collisionWorld,
    'island_pier_tip_water_guard',
    -36.7,
    55.85,
    -31.3,
    55.85,
    0.45,
    ISLAND_WATER_Y - 1.5,
    ISLAND_PIER_Y + 1.6,
  );

  // 係船柱（ボラード）＋コライダー
  const bollardGeo = trackGeo(new THREE.CylinderGeometry(0.18, 0.22, 0.62, 10));
  const bollardCoords: ReadonlyArray<readonly [number, number]> = [
    [-39.2, 42.0],
    [-39.2, 52.0],
    [-28.8, 42.0],
    [-28.8, 52.0],
  ];
  for (let i = 0; i < bollardCoords.length; i += 1) {
    const [bx, bz] = bollardCoords[i];
    const bm = new THREE.Mesh(bollardGeo, ironMat);
    bm.position.set(bx, ISLAND_PIER_Y + 0.31, bz);
    bm.receiveShadow = true;
    pierGroup.add(bm);
    collisionWorld.upsertCollider(
      `island_pier_bollard_${i}`,
      bx,
      bz,
      0.46,
      0.46,
      0,
      ISLAND_PIER_Y - 0.2,
      ISLAND_PIER_Y + 0.85,
    );
  }

  // 救命浮き輪（赤白）
  const buoyGeo = trackGeo(new THREE.TorusGeometry(0.36, 0.1, 8, 18));
  const buoyMesh = new THREE.Mesh(buoyGeo, redAccentMat);
  buoyMesh.position.set(-28.4, ISLAND_PIER_Y + 0.72, 49.0);
  buoyMesh.rotation.y = Math.PI * 0.5;
  pierGroup.add(buoyMesh);
  const buoyBandGeo = trackGeo(new THREE.TorusGeometry(0.36, 0.105, 8, 18, Math.PI * 0.28));
  for (let i = 0; i < 4; i += 1) {
    const band = new THREE.Mesh(buoyBandGeo, lifebuoyWhiteMat);
    band.position.copy(buoyMesh.position);
    band.rotation.set(0, Math.PI * 0.5, (i * Math.PI) / 2);
    pierGroup.add(band);
  }

  // =========================================================================
  // 2. 南西：しまの案内所（開放ガラス窓口＋カウンター＋木製デッキ＋正面段差＋歩行面同期）
  // =========================================================================
  const infoCx = (ISLAND_INFO_CENTER_RECT.minX + ISLAND_INFO_CENTER_RECT.maxX) * 0.5;
  const infoCz = (ISLAND_INFO_CENTER_RECT.minZ + ISLAND_INFO_CENTER_RECT.maxZ) * 0.5;
  const infoW = ISLAND_INFO_CENTER_RECT.maxX - ISLAND_INFO_CENTER_RECT.minX;
  const infoD = ISLAND_INFO_CENTER_RECT.maxZ - ISLAND_INFO_CENTER_RECT.minZ;
  const infoBaseY = ISLAND_INFO_CENTER_LAYOUT.baseY;
  const infoDeckW = ISLAND_INFO_CENTER_LAYOUT.deckMaxX - ISLAND_INFO_CENTER_LAYOUT.deckMinX;
  const infoDeckD = ISLAND_INFO_CENTER_LAYOUT.deckMaxZ - ISLAND_INFO_CENTER_LAYOUT.deckMinZ;
  const infoDeckCz = (ISLAND_INFO_CENTER_LAYOUT.deckMinZ + ISLAND_INFO_CENTER_LAYOUT.deckMaxZ) * 0.5;
  const infoDeckLocalZ = infoDeckCz - infoCz;
  const infoDeckTopLocalY = ISLAND_INFO_CENTER_LAYOUT.deckTopY - infoBaseY; // 0.27m
  const infoStepW = ISLAND_INFO_CENTER_LAYOUT.stepMaxX - ISLAND_INFO_CENTER_LAYOUT.stepMinX;
  const infoStepD = ISLAND_INFO_CENTER_LAYOUT.stepMaxZ - ISLAND_INFO_CENTER_LAYOUT.stepMinZ;
  const infoStepCz = (ISLAND_INFO_CENTER_LAYOUT.stepMinZ + ISLAND_INFO_CENTER_LAYOUT.stepMaxZ) * 0.5;
  const infoStepTopLocalY = ISLAND_INFO_CENTER_LAYOUT.frontStepTopY - infoBaseY; // 0.135m

  const infoGroup = new THREE.Group();
  infoGroup.name = 'IslandInfoCenter';
  infoGroup.position.set(infoCx, infoBaseY, infoCz);
  group.add(infoGroup);

  // 石積み基礎（地中0.55m埋め込み・天端 Y=1.30m）＋木製テラス床（上面 Y=1.42m）＋正面低段差（上面 Y=1.285m）
  addBoxPart(infoGroup, infoW + 1.4, 0.7, infoDeckD + 0.3, 0, -0.2, infoDeckLocalZ, stoneMat, trackGeo);
  addBoxPart(infoGroup, infoDeckW, 0.12, infoDeckD, 0, infoDeckTopLocalY - 0.06, infoDeckLocalZ, woodMat, trackGeo);
  // 正面ステップはデッキ前面 Z=32.75 と非同一平面になるよう 2cm 離した Z=32.77 始点で描画
  const stepBoxMinZ = ISLAND_INFO_CENTER_LAYOUT.stepMinZ + 0.02;
  const stepBoxD = ISLAND_INFO_CENTER_LAYOUT.stepMaxZ - stepBoxMinZ;
  const stepBoxLocalZ = (stepBoxMinZ + ISLAND_INFO_CENTER_LAYOUT.stepMaxZ) * 0.5 - infoCz;
  const stepBoxBottomLocalY = -0.2;
  const stepBoxH = infoStepTopLocalY - stepBoxBottomLocalY;
  addBoxPart(
    infoGroup,
    infoStepW,
    stepBoxH,
    stepBoxD,
    0,
    stepBoxBottomLocalY + stepBoxH * 0.5,
    stepBoxLocalZ,
    woodMat,
    trackGeo,
  );
  // 背面・側面壁（デッキ上面 local y=0.27 に厳密接地・南側 Z=+infoD/2 は開放ガラス窓口）
  addBoxPart(infoGroup, infoW, 2.95, 0.28, 0, infoDeckTopLocalY + 1.475, -infoD * 0.5 + 0.14, plasterMat, trackGeo);
  addBoxPart(infoGroup, 0.28, 2.95, infoD - 0.58, -infoW * 0.5 + 0.14, infoDeckTopLocalY + 1.475, 0.01, woodMat, trackGeo);
  addBoxPart(infoGroup, 0.28, 2.95, infoD - 0.58, infoW * 0.5 - 0.14, infoDeckTopLocalY + 1.475, 0.01, woodMat, trackGeo);
  // 南面：腰壁＋受付カウンター天板（上面 Y=2.42m = デッキ面+1.00m）＋両端柱＋ガラス枠
  addBoxPart(infoGroup, infoW, 0.92, 0.26, 0, infoDeckTopLocalY + 0.46, infoD * 0.5 - 0.13, woodMat, trackGeo);
  addBoxPart(infoGroup, infoW - 0.2, 0.08, 0.68, 0, infoDeckTopLocalY + 0.96, infoD * 0.5 - 0.1, darkWoodMat, trackGeo);
  for (const px of [-infoW * 0.5 + 0.18, -1.65, 1.65, infoW * 0.5 - 0.18]) {
    addBoxPart(infoGroup, 0.22, 1.77, 0.22, px, infoDeckTopLocalY + 1.885, infoD * 0.5 - 0.12, darkWoodMat, trackGeo);
  }
  // 左右のサッシ付きガラス窓（中央 3.1m は開放受付窓）
  addBoxPart(infoGroup, 2.4, 1.72, 0.05, -2.95, infoDeckTopLocalY + 1.885, infoD * 0.5 - 0.12, glassMat, trackGeo);
  addBoxPart(infoGroup, 2.4, 1.72, 0.05, 2.95, infoDeckTopLocalY + 1.885, infoD * 0.5 - 0.12, glassMat, trackGeo);
  // 上部まぐさ＋屋根（軒先が深く立体的な切妻／片流れネイビー金属屋根）
  addBoxPart(infoGroup, infoW + 0.15, 0.36, 0.3, 0, 3.22, infoD * 0.5 - 0.13, darkWoodMat, trackGeo);
  addBoxPart(infoGroup, infoW + 2.2, 0.22, infoD * 0.62 + 1.2, 0, 3.9, -infoD * 0.24, navyRoofMat, trackGeo, -0.22);
  addBoxPart(infoGroup, infoW + 2.2, 0.22, infoD * 0.62 + 1.4, 0, 3.9, infoD * 0.28, navyRoofMat, trackGeo, 0.22);
  addBoxPart(infoGroup, infoW + 2.25, 0.18, 0.28, 0, 4.42, 0.04, ironMat, trackGeo);

  // 内部棚・小物・暖かい天井照明・壁掛け観光マップポスター（1024×512）
  addBoxPart(infoGroup, infoW - 1.4, 0.1, 0.45, 0, 1.75, -infoD * 0.5 + 0.55, darkWoodMat, trackGeo);
  addBoxPart(infoGroup, infoW - 1.4, 0.1, 0.45, 0, 2.35, -infoD * 0.5 + 0.55, darkWoodMat, trackGeo);
  addBoxPart(infoGroup, 1.2, 0.14, 0.42, 0, 3.16, 0.0, infoInteriorGlowMat, trackGeo);
  const mapPoster = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(2.4, 1.2)),
    mapBoardMat,
  );
  mapPoster.position.set(0, 2.15, -infoD * 0.5 + 0.3);
  infoGroup.add(mapPoster);

  // 案内所正面看板（`しまの あんないじょ / たけしば ゆき きっぷ`）
  const infoSignBoard = new THREE.Mesh(
    trackGeo(makeAtlasPlane(4.4, 1.32, 0.0, 0.5, 0.5, 1.0)),
    signMat,
  );
  infoSignBoard.position.set(0, 3.55, infoD * 0.5 + 0.72);
  infoGroup.add(infoSignBoard);

  // 外置き案内マップボード（1024×512 観光マップ＋コライダー）
  const mapBoardY = sampleIslandGroundY(ISLAND_MAP_BOARD_POS.x, ISLAND_MAP_BOARD_POS.z);
  const boardGroup = new THREE.Group();
  boardGroup.name = 'IslandMapSignBoard';
  boardGroup.position.set(ISLAND_MAP_BOARD_POS.x, mapBoardY, ISLAND_MAP_BOARD_POS.z);
  boardGroup.rotation.y = ISLAND_MAP_BOARD_POS.yaw;
  addBoxPart(boardGroup, 0.12, 1.9, 0.12, -0.98, 0.95, 0, darkWoodMat, trackGeo);
  addBoxPart(boardGroup, 0.12, 1.9, 0.12, 0.98, 0.95, 0, darkWoodMat, trackGeo);
  addBoxPart(boardGroup, 2.26, 1.2, 0.1, 0, 1.5, 0, darkWoodMat, trackGeo);
  const boardFace = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(2.08, 1.04)),
    mapBoardMat,
  );
  boardFace.position.set(0, 1.5, 0.062);
  boardGroup.add(boardFace);
  group.add(boardGroup);
  collisionWorld.upsertCollider(
    'island_map_board',
    ISLAND_MAP_BOARD_POS.x,
    ISLAND_MAP_BOARD_POS.z,
    2.25,
    0.42,
    ISLAND_MAP_BOARD_POS.yaw,
    mapBoardY - 0.5,
    mapBoardY + 2.2,
  );

  // 正面木製デッキ＆正面段差の歩行可能サーフェス登録（足めり込み完全ゼロ）
  collisionWorld.upsertWalkableSurface(
    'island_info_deck_walkable',
    infoCx,
    infoDeckCz,
    infoDeckW,
    infoDeckD,
    0,
    'none',
    ISLAND_INFO_CENTER_LAYOUT.deckTopY,
    ISLAND_INFO_CENTER_LAYOUT.deckTopY,
    false,
  );
  collisionWorld.upsertWalkableSurface(
    'island_info_step_walkable',
    infoCx,
    infoStepCz,
    infoStepW,
    infoStepD,
    0,
    'none',
    ISLAND_INFO_CENTER_LAYOUT.frontStepTopY,
    ISLAND_INFO_CENTER_LAYOUT.frontStepTopY,
    false,
  );

  // 本体／カウンター背面コライダー（正面デッキ Z ∈ [31.08, 32.75] 上の見えない壁を完全解消）
  const infoColW = ISLAND_INFO_CENTER_LAYOUT.colliderMaxX - ISLAND_INFO_CENTER_LAYOUT.colliderMinX;
  const infoColD = ISLAND_INFO_CENTER_LAYOUT.colliderMaxZ - ISLAND_INFO_CENTER_LAYOUT.colliderMinZ;
  const infoColCz = (ISLAND_INFO_CENTER_LAYOUT.colliderMinZ + ISLAND_INFO_CENTER_LAYOUT.colliderMaxZ) * 0.5;
  collisionWorld.upsertCollider(
    'island_info_center_obb',
    infoCx,
    infoColCz,
    infoColW,
    infoColD,
    0,
    infoBaseY - 0.5,
    infoBaseY + 4.8,
  );

  // =========================================================================
  // 3. 北側高台：しおかぜ灯台＋石積み擁壁＋アプローチ階段＋展望デッキ＋回転サーチライト
  // =========================================================================
  const lhBaseY = ISLAND_LIGHTHOUSE_LAYOUT.baseY;
  const lhGroup = new THREE.Group();
  lhGroup.name = 'ShiokazeLighthouse';
  lhGroup.position.set(ISLAND_LIGHTHOUSE_POS.x, lhBaseY, ISLAND_LIGHTHOUSE_POS.z);
  group.add(lhGroup);

  // 八角形の石積み基礎（PI/8 回転で正面 +Z に平坦面を配置・local Y∈[-0.60, +1.50]）
  const plinthGeo = trackGeo(
    new THREE.CylinderGeometry(4.15, 4.65, ISLAND_LIGHTHOUSE_LAYOUT.plinthHeight, 8),
  );
  const plinthMesh = new THREE.Mesh(plinthGeo, stoneMat);
  plinthMesh.position.y = ISLAND_LIGHTHOUSE_LAYOUT.plinthTopLocalY - ISLAND_LIGHTHOUSE_LAYOUT.plinthHeight * 0.5;
  plinthMesh.rotation.y = Math.PI / 8;
  plinthMesh.receiveShadow = true;
  lhGroup.add(plinthMesh);

  // 入口石積みポーチ本体（垂直正面 local Z=+4.30・円塔内部まで貫入させて浮き/基礎食い込み根絶）
  const vestW = ISLAND_LIGHTHOUSE_LAYOUT.vestibuleWidth;
  const vestFrontZ = ISLAND_LIGHTHOUSE_LAYOUT.vestibuleFrontLocalZ;
  const vestD = 2.1;
  addBoxPart(lhGroup, vestW, 3.35, vestD, 0, 1.375, vestFrontZ - vestD * 0.5, stoneMat, trackGeo);
  addBoxPart(lhGroup, vestW + 0.18, 0.16, 1.35, 0, 3.13, 3.72, stoneMat, trackGeo);

  // 3段石段（底面から積層・幅とYとZを非同一平面化し Zファイティング/隙間ゼロ・歩行面完全同期）
  const stepBottomLocalY = -0.35;
  for (let i = 0; i < ISLAND_LIGHTHOUSE_LAYOUT.steps.length; i += 1) {
    const st = ISLAND_LIGHTHOUSE_LAYOUT.steps[i];
    const visualMinZ = vestFrontZ + 0.02;
    const visualMaxZ = st.localZMax;
    const visualD = visualMaxZ - visualMinZ;
    const baseY = i === 0 ? stepBottomLocalY : ISLAND_LIGHTHOUSE_LAYOUT.steps[i - 1].topLocalY - 0.02;
    const visualH = st.topLocalY - baseY;
    addBoxPart(
      lhGroup,
      st.width,
      visualH,
      visualD,
      0,
      baseY + visualH * 0.5,
      (visualMinZ + visualMaxZ) * 0.5,
      stoneMat,
      trackGeo,
    );
    collisionWorld.upsertWalkableSurface(
      st.id,
      ISLAND_LIGHTHOUSE_POS.x,
      ISLAND_LIGHTHOUSE_POS.z + (st.localZMin + st.localZMax) * 0.5,
      st.width,
      st.localZMax - st.localZMin,
      0,
      'none',
      lhBaseY + st.topLocalY,
      lhBaseY + st.topLocalY,
      false,
    );
  }

  // ドア枠・扉・真鍮ハンドル・庇（3段目天端 local Y=0.54 に隙間ゼロ接地）
  const doorBaseY = ISLAND_LIGHTHOUSE_LAYOUT.doorThresholdLocalY;
  addBoxPart(lhGroup, 0.12, 2.18, 0.14, -0.68, doorBaseY + 1.09, vestFrontZ + 0.05, darkWoodMat, trackGeo);
  addBoxPart(lhGroup, 0.12, 2.18, 0.14, 0.68, doorBaseY + 1.09, vestFrontZ + 0.05, darkWoodMat, trackGeo);
  addBoxPart(lhGroup, 1.48, 0.14, 0.16, 0, doorBaseY + 2.25, vestFrontZ + 0.06, darkWoodMat, trackGeo);
  addBoxPart(lhGroup, 1.24, 2.14, 0.08, 0, doorBaseY + 1.07, vestFrontZ + 0.03, woodMat, trackGeo);
  addBoxPart(lhGroup, 0.08, 0.08, 0.1, 0.44, doorBaseY + 1.02, vestFrontZ + 0.11, brassMat, trackGeo);
  addBoxPart(lhGroup, 1.88, 0.14, 0.68, 0, doorBaseY + 2.39, vestFrontZ + 0.32, navyRoofMat, trackGeo);

  // テーパー漆喰円塔＋赤アクセント帯＋丸窓サッシ
  const towerGeo = trackGeo(new THREE.CylinderGeometry(2.15, 3.15, 14.5, 20));
  const towerMesh = new THREE.Mesh(towerGeo, plasterMat);
  towerMesh.position.y = 8.6;
  towerMesh.receiveShadow = true;
  lhGroup.add(towerMesh);

  const bandGeo = trackGeo(new THREE.CylinderGeometry(2.58, 2.8, 2.6, 20));
  const bandMesh = new THREE.Mesh(bandGeo, redAccentMat);
  bandMesh.position.y = 9.4;
  lhGroup.add(bandMesh);

  const topBandGeo = trackGeo(new THREE.CylinderGeometry(2.18, 2.3, 1.3, 20));
  const topBandMesh = new THREE.Mesh(topBandGeo, redAccentMat);
  topBandMesh.position.y = 14.8;
  lhGroup.add(topBandMesh);

  // 張り出しバルコニー＆鉄製手すり
  const galleryGeo = trackGeo(new THREE.CylinderGeometry(3.25, 2.85, 0.52, 20));
  const galleryMesh = new THREE.Mesh(galleryGeo, stoneMat);
  galleryMesh.position.y = 15.85;
  lhGroup.add(galleryMesh);

  const railRingGeo = trackGeo(new THREE.TorusGeometry(3.05, 0.06, 6, 24));
  const railRingTop = new THREE.Mesh(railRingGeo, ironMat);
  railRingTop.rotation.x = Math.PI * 0.5;
  railRingTop.position.y = 16.95;
  lhGroup.add(railRingTop);
  const railPostGeo = trackGeo(new THREE.CylinderGeometry(0.045, 0.045, 1.0, 6));
  for (let i = 0; i < 12; i += 1) {
    const a = (i / 12) * Math.PI * 2;
    const p = new THREE.Mesh(railPostGeo, ironMat);
    p.position.set(Math.cos(a) * 3.05, 16.5, Math.sin(a) * 3.05);
    lhGroup.add(p);
  }

  // ガラス灯室＆フレネルレンズコア＆赤いドーム屋根＆避雷針
  const lanternRoomGeo = trackGeo(new THREE.CylinderGeometry(1.72, 1.72, 2.55, 12));
  const lanternRoom = new THREE.Mesh(lanternRoomGeo, glassMat);
  lanternRoom.position.y = 17.35;
  lhGroup.add(lanternRoom);

  const fresnelCoreMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfff9db,
      emissive: 0xffd166,
      emissiveIntensity: 0.75,
      roughness: 0.15,
    }),
  );
  nightEmissives.push({ mat: fresnelCoreMat, day: 0.75, night: 3.5 });
  const fresnelCore = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.7, 0.7, 1.45, 12)),
    fresnelCoreMat,
  );
  fresnelCore.position.y = 17.35;
  lhGroup.add(fresnelCore);

  const domeGeo = trackGeo(new THREE.SphereGeometry(1.88, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.55));
  const domeMesh = new THREE.Mesh(domeGeo, redAccentMat);
  domeMesh.position.y = 18.6;
  lhGroup.add(domeMesh);

  const finial = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.04, 0.1, 1.9, 8)),
    brassMat,
  );
  finial.position.y = 21.1;
  lhGroup.add(finial);

  // 回転するサーチライト光束（夜間強調）
  const beamPivot = new THREE.Group();
  beamPivot.position.set(0, 17.35, 0);
  lhGroup.add(beamPivot);
  const beamGeo = trackGeo(new THREE.ConeGeometry(4.2, 46.0, 14, 1, true));
  beamGeo.rotateX(Math.PI * 0.5);
  beamGeo.translate(0, 0, 23.5);
  const beamMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xfff2b2,
      transparent: true,
      opacity: 0.04,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  const beamA = new THREE.Mesh(beamGeo, beamMat);
  const beamB = new THREE.Mesh(beamGeo, beamMat);
  beamB.rotation.y = Math.PI;
  beamPivot.add(beamA, beamB);

  collisionWorld.upsertCollider(
    'island_lighthouse_obb',
    ISLAND_LIGHTHOUSE_POS.x,
    ISLAND_LIGHTHOUSE_POS.z - 0.1,
    8.4,
    8.4,
    0,
    lhBaseY - 2.0,
    lhBaseY + 18.0,
  );
  // 玄関ポーチ背面コライダー（正面石段 1〜3 段 Z∈[-38.70, -37.15] は完全に歩行可能）
  collisionWorld.upsertCollider(
    'island_lighthouse_vestibule_obb',
    ISLAND_LIGHTHOUSE_POS.x,
    ISLAND_LIGHTHOUSE_POS.z + 3.45,
    vestW + 0.04,
    1.7,
    0,
    lhBaseY - 0.5,
    lhBaseY + 4.0,
  );

  // 展望デッキ（灯台手前の木製バルコニー＋手すり＋看板＋石積み擁壁全辺コライダー）
  const dkW = ISLAND_DECK_RECT.maxX - ISLAND_DECK_RECT.minX;
  const dkD = ISLAND_DECK_RECT.maxZ - ISLAND_DECK_RECT.minZ;
  const dkCx = (ISLAND_DECK_RECT.minX + ISLAND_DECK_RECT.maxX) * 0.5;
  const dkCz = (ISLAND_DECK_RECT.minZ + ISLAND_DECK_RECT.maxZ) * 0.5;
  addBoxPart(group, dkW, 0.28, dkD, dkCx, lhBaseY - 0.08, dkCz, woodMat, trackGeo);
  addBoxPart(group, dkW + 0.44, 0.65, dkD + 0.44, dkCx, lhBaseY - 0.56, dkCz, stoneMat, trackGeo);
  // FIX-NPC1-POLISH: 展望デッキ上面 Y = ISLAND_DECK_TOP_Y (8.26m) を CollisionWorld 歩行面へ登録（-6cm 足元めり込み根治）
  collisionWorld.upsertWalkableSurface(
    'island_observation_deck_walkable',
    dkCx,
    dkCz,
    dkW,
    dkD,
    0,
    'none',
    ISLAND_DECK_TOP_Y,
    ISLAND_DECK_TOP_Y,
    false,
  );
  // 展望デッキ西・東・南脇の手すり（南スロープ入口 X∈[-4.0, +4.0] と北灯台動線を開放）
  addBoxPart(group, 0.14, 0.96, dkD - 0.12, ISLAND_DECK_RECT.minX + 0.15, lhBaseY + 0.54, dkCz, darkWoodMat, trackGeo);
  addBoxPart(group, 0.14, 0.96, dkD - 0.12, ISLAND_DECK_RECT.maxX - 0.15, lhBaseY + 0.54, dkCz, darkWoodMat, trackGeo);
  addBoxPart(group, 3.35, 0.96, 0.14, -5.725, lhBaseY + 0.54, ISLAND_DECK_RECT.maxZ - 0.15, darkWoodMat, trackGeo);
  addBoxPart(group, 3.35, 0.96, 0.14, 5.725, lhBaseY + 0.54, ISLAND_DECK_RECT.maxZ - 0.15, darkWoodMat, trackGeo);

  // 展望デッキ石積み擁壁・手すりコライダー（全辺：下から壁へのめり込みも上での転落も防止）
  collisionWorld.upsertCollider(
    'island_deck_wall_w',
    ISLAND_DECK_RECT.minX - 0.05,
    dkCz,
    0.58,
    dkD + 0.5,
    0,
    lhBaseY - 2.8,
    lhBaseY + 1.5,
  );
  collisionWorld.upsertCollider(
    'island_deck_wall_e',
    ISLAND_DECK_RECT.maxX + 0.05,
    dkCz,
    0.58,
    dkD + 0.5,
    0,
    lhBaseY - 2.8,
    lhBaseY + 1.5,
  );
  collisionWorld.upsertCollider(
    'island_deck_wall_sw',
    -5.85,
    -27.45,
    3.7,
    0.65,
    0,
    lhBaseY - 2.8,
    lhBaseY + 1.3,
  );
  collisionWorld.upsertCollider(
    'island_deck_wall_se',
    5.85,
    -27.45,
    3.7,
    0.65,
    0,
    lhBaseY - 2.8,
    lhBaseY + 1.3,
  );
  // 北側脇（デッキ上 Y=8.26 では灯台周りを自由に歩け、下からの擁壁侵入のみブロック）
  collisionWorld.upsertCollider(
    'island_deck_wall_nw',
    -6.05,
    -35.6,
    3.3,
    0.55,
    0,
    lhBaseY - 2.8,
    lhBaseY + 0.1,
  );
  collisionWorld.upsertCollider(
    'island_deck_wall_ne',
    6.05,
    -35.6,
    3.3,
    0.55,
    0,
    lhBaseY - 2.8,
    lhBaseY + 0.1,
  );

  // 灯台看板＋支柱＋コライダー
  const lhSign = new THREE.Mesh(
    trackGeo(makeAtlasPlane(2.6, 1.05, 0.5, 0.5, 1.0, 1.0)),
    signMat,
  );
  lhSign.position.set(5.4, lhBaseY + 1.55, -28.0);
  lhSign.rotation.y = -0.35;
  group.add(lhSign);
  addBoxPart(group, 0.14, 1.55, 0.14, 5.4, lhBaseY + 0.78, -28.0, darkWoodMat, trackGeo, 0, -0.35, 0);
  collisionWorld.upsertCollider(
    'island_lighthouse_sign',
    5.4,
    -28.0,
    2.6,
    0.45,
    -0.35,
    lhBaseY - 0.5,
    lhBaseY + 2.3,
  );

  // 南スロープの石段視覚ステップ（踏面上面を sampleIslandGroundY + 0.5cm へ揃え足めり込み・Zファイティング双方防止）
  const stairGeo = trackGeo(new THREE.BoxGeometry(5.6, 0.22, 0.85));
  const stairCount = 16;
  const stairInst = new THREE.InstancedMesh(stairGeo, stoneMat, stairCount);
  stairInst.name = 'IslandLighthouseSteps';
  stairInst.receiveShadow = true;
  for (let i = 0; i < stairCount; i += 1) {
    const t = i / (stairCount - 1);
    const sz = -6.8 + t * (-26.8 - -6.8);
    const sy = sampleIslandGroundY(0, sz);
    dummy.position.set(0, sy - 0.105, sz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    stairInst.setMatrixAt(i, dummy.matrix);
  }
  stairInst.instanceMatrix.needsUpdate = true;
  group.add(stairInst);

  // スロープ左右の石積み擁壁エッジ（10ブロックすべてに正確な OBB コライダーを登録）
  for (const side of [-1, 1] as const) {
    for (let k = 0; k < 5; k += 1) {
      const sz = -9.5 - k * 4.0;
      const sy = sampleIslandGroundY(side * 4.6, sz);
      addBoxPart(group, 1.2, 1.6, 3.8, side * 4.7, sy - 0.2, sz, stoneMat, trackGeo);
      collisionWorld.upsertCollider(
        `island_lh_slope_wall_${side < 0 ? 'w' : 'e'}_${k}`,
        side * 4.7,
        sz,
        1.28,
        3.88,
        0,
        sy - 2.5,
        sy + 1.1,
      );
    }
  }

  // =========================================================================
  // 4. 東側「海賊の入り江」：石砦跡・木箱・樽・看板（全コライダー登録済み）
  // =========================================================================
  const coveSign = new THREE.Mesh(
    trackGeo(makeAtlasPlane(2.5, 1.0, 0.0, 0.0, 0.5, 0.5)),
    signMat,
  );
  const coveSignY = sampleIslandGroundY(33.2, 5.2);
  coveSign.position.set(33.2, coveSignY + 1.5, 5.2);
  coveSign.rotation.y = -Math.PI * 0.42;
  group.add(coveSign);
  addBoxPart(group, 0.14, 1.6, 0.14, 33.2, coveSignY + 0.75, 5.2, darkWoodMat, trackGeo);
  collisionWorld.upsertCollider(
    'island_cove_sign',
    33.2,
    5.2,
    2.55,
    0.45,
    -Math.PI * 0.42,
    coveSignY - 0.5,
    coveSignY + 2.2,
  );

  // 宝箱の石台座＋コライダー
  const daisY = sampleIslandGroundY(44.5, 2.0);
  addBoxPart(group, 3.0, 0.5, 3.0, 44.5, daisY - 0.08, 2.0, stoneMat, trackGeo);
  collisionWorld.upsertCollider(
    'island_treasure_dais',
    44.5,
    2.0,
    3.05,
    3.05,
    0,
    daisY - 0.8,
    daisY + 1.4,
  );

  // 木箱＆樽（海賊雰囲気づくり＋全個体 OBB コライダー）
  const crateSpecs: ReadonlyArray<readonly [number, number, number]> = [
    [41.8, -1.6, 0.92],
    [42.9, -2.0, 0.72],
    [43.2, 5.2, 0.85],
  ];
  for (let i = 0; i < crateSpecs.length; i += 1) {
    const [cx, cz, s] = crateSpecs[i];
    const cy = sampleIslandGroundY(cx, cz);
    const ry = cx * 0.4;
    addBoxPart(group, s, s, s, cx, cy + s * 0.5, cz, darkWoodMat, trackGeo, 0, ry, 0);
    collisionWorld.upsertCollider(
      `island_cove_crate_${i}`,
      cx,
      cz,
      s + 0.06,
      s + 0.06,
      ry,
      cy - 0.4,
      cy + s + 0.4,
    );
  }
  const barrelGeo = trackGeo(new THREE.CylinderGeometry(0.36, 0.34, 0.92, 10));
  const barrelSpecs: ReadonlyArray<readonly [number, number]> = [
    [41.2, 5.1],
    [42.1, 5.7],
    [45.8, -1.4],
  ];
  for (let i = 0; i < barrelSpecs.length; i += 1) {
    const [bx, bz] = barrelSpecs[i];
    const by = sampleIslandGroundY(bx, bz);
    const bMesh = new THREE.Mesh(barrelGeo, woodMat);
    bMesh.position.set(bx, by + 0.46, bz);
    bMesh.receiveShadow = true;
    group.add(bMesh);
    collisionWorld.upsertCollider(
      `island_cove_barrel_${i}`,
      bx,
      bz,
      0.78,
      0.78,
      0,
      by - 0.4,
      by + 1.2,
    );
  }

  // =========================================================================
  // 5. ランタン街灯（InstancedMesh 2 DC + ハロー 1 DC + 全 15 本支柱コライダー）
  // =========================================================================
  const poleGeo = trackGeo(new THREE.CylinderGeometry(0.075, 0.11, 2.65, 8));
  const lanternHeadGeo = trackGeo(new THREE.BoxGeometry(0.36, 0.44, 0.36));
  const poleInst = new THREE.InstancedMesh(poleGeo, ironMat, ISLAND_LANTERNS.length);
  const headInst = new THREE.InstancedMesh(lanternHeadGeo, lanternGlassMat, ISLAND_LANTERNS.length);
  const haloTex = trackTex(createWarmHaloTexture());
  const haloMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: haloTex,
      transparent: true,
      opacity: 0.08,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  const haloGeo = trackGeo(new THREE.PlaneGeometry(2.6, 2.6));
  haloGeo.rotateX(-Math.PI * 0.5);
  const haloInst = new THREE.InstancedMesh(haloGeo, haloMat, ISLAND_LANTERNS.length);
  poleInst.name = 'IslandLanternPoles';
  headInst.name = 'IslandLanternHeads';
  haloInst.name = 'IslandLanternHalos';

  for (let i = 0; i < ISLAND_LANTERNS.length; i += 1) {
    const l = ISLAND_LANTERNS[i];
    const ly = sampleIslandGroundY(l.x, l.z);
    dummy.position.set(l.x, ly + 1.32, l.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    poleInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(l.x, ly + 2.75, l.z);
    dummy.updateMatrix();
    headInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(l.x, ly + 0.08, l.z);
    dummy.updateMatrix();
    haloInst.setMatrixAt(i, dummy.matrix);

    collisionWorld.upsertCollider(
      `island_lantern_${i}`,
      l.x,
      l.z,
      0.36,
      0.36,
      0,
      ly - 0.5,
      ly + 3.0,
    );
  }
  poleInst.instanceMatrix.needsUpdate = true;
  headInst.instanceMatrix.needsUpdate = true;
  haloInst.instanceMatrix.needsUpdate = true;
  group.add(poleInst, headInst, haloInst);

  // =========================================================================
  // 6. 竹芝共有 リアルヤシ（26本）＋多層広葉樹（22本）＋海辺低木（36株）
  // =========================================================================
  const floraTex = createSharedPalmAndShrubTextures(maxAnisotropy);
  for (const t of floraTex.allTextures) trackTex(t);

  const palmSpecs = ISLAND_TREES.filter((t) => t.kind === 'palm');
  const palmTrunkGeo = trackGeo(createRealisticPalmTrunkGeometry());
  const palmCanopyGeo = trackGeo(createRealisticPalmCanopyGeometry());
  const palmBarkMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: floraTex.palmBark.map,
      normalMap: floraTex.palmBark.normalMap,
      normalScale: new THREE.Vector2(1.0, 1.0),
      roughnessMap: sharedPbr?.groundSurfaceRoughnessMap ?? null,
      roughness: 0.92,
      metalness: 0.0,
      envMapIntensity: 0.72,
    }),
  );
  const palmFrondMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: floraTex.palmFrond.map,
      normalMap: floraTex.palmFrond.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughness: 0.74,
      metalness: 0.0,
      alphaTest: 0.4,
      transparent: false,
      depthWrite: true,
      side: THREE.DoubleSide,
      envMapIntensity: 0.78,
    }),
  );
  const palmTrunkInst = new THREE.InstancedMesh(palmTrunkGeo, palmBarkMat, palmSpecs.length);
  const palmCanopyInst = new THREE.InstancedMesh(palmCanopyGeo, palmFrondMat, palmSpecs.length);
  palmTrunkInst.name = 'IslandRealisticPalmTrunks';
  palmCanopyInst.name = 'IslandRealisticPalmFronds';
  palmTrunkInst.receiveShadow = true;
  palmCanopyInst.receiveShadow = true;

  for (let i = 0; i < palmSpecs.length; i += 1) {
    const p = palmSpecs[i];
    const py = sampleIslandGroundY(p.x, p.z);
    dummy.position.set(p.x, py - 0.14, p.z);
    dummy.rotation.set(0, p.yaw, 0);
    dummy.scale.setScalar(p.scale);
    dummy.updateMatrix();
    palmTrunkInst.setMatrixAt(i, dummy.matrix);
    palmCanopyInst.setMatrixAt(i, dummy.matrix);
    collisionWorld.upsertCollider(
      `island_palm_${i}`,
      p.x,
      p.z,
      0.56,
      0.56,
      0,
      py - 0.5,
      py + 3.2,
    );
  }
  palmTrunkInst.instanceMatrix.needsUpdate = true;
  palmCanopyInst.instanceMatrix.needsUpdate = true;
  group.add(palmTrunkInst, palmCanopyInst);

  // 多層広葉樹（vegetationSystem.ts 共有）
  const broadleafPlacements: VegetationTreePlacement[] = ISLAND_TREES.filter(
    (t) => t.kind === 'broadleaf',
  ).map((t, i) => ({
    id: `island_broadleaf_${i}`,
    x: t.x,
    z: t.z,
    baseY: sampleIslandGroundY(t.x, t.z) - 0.12,
    scale: t.scale,
    yaw: t.yaw,
    hasPit: false,
    species: i % 2 === 0 ? 'broadleaf' : 'zelkova',
    tintHex: i % 3 === 0 ? 0xffffff : i % 3 === 1 ? 0xd9f99d : 0xbef264,
  }));
  buildRealisticInstancedTrees(
    group,
    broadleafPlacements,
    maxAnisotropy,
    trackGeo,
    trackMat,
    trackTex,
    (id, cx, cz, w, d, rotY, minY, maxY) => {
      collisionWorld.upsertCollider(id, cx, cz, w, d, rotY, minY, maxY);
    },
  );

  // 海辺低木クラスタ（1 DC InstancedMesh）
  const shrubGeo = trackGeo(createCoastalShrubClusterGeometry());
  const shrubMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: floraTex.shrubFoliageMap,
      roughness: 0.84,
      metalness: 0.0,
      alphaTest: 0.4,
      transparent: false,
      depthWrite: true,
      side: THREE.DoubleSide,
      envMapIntensity: 0.76,
    }),
  );
  const shrubCount = 32;
  const shrubInst = new THREE.InstancedMesh(shrubGeo, shrubMat, shrubCount);
  shrubInst.name = 'IslandCoastalShrubs';
  shrubInst.receiveShadow = true;
  for (let i = 0; i < shrubCount; i += 1) {
    const a = (i / shrubCount) * Math.PI * 2;
    const r = 13.0 + ((i * 7) % 5) * 4.2;
    const sx = Math.cos(a) * r;
    const sz = Math.sin(a) * r - 2.0;
    // ビーチ中心・灯台スロープを避ける
    if (sz > 23.0 || (Math.abs(sx) < 6.5 && sz < -5.0 && sz > -49.0)) {
      dummy.position.set(-28.0 + (i % 4) * 1.4, sampleIslandGroundY(-28.0 + (i % 4) * 1.4, 20.0), 20.0);
    } else {
      dummy.position.set(sx, sampleIslandGroundY(sx, sz) - 0.08, sz);
    }
    dummy.rotation.set(0, i * 1.1, 0);
    dummy.scale.setScalar(1.0 + (i % 3) * 0.28);
    dummy.updateMatrix();
    shrubInst.setMatrixAt(i, dummy.matrix);
  }
  shrubInst.instanceMatrix.needsUpdate = true;
  group.add(shrubInst);

  // =========================================================================
  // 7. 海岸線安全境界 OBB（48分割・ISLAND_SHORE_CLAMP_MARGIN_M 同期・桟橋脇隙間完全封鎖）
  // =========================================================================
  const ringSegs = 48;
  const shoreRingCenterOffset = -ISLAND_SHORE_CLAMP_MARGIN_M + 0.5; // 内面 = shoreR - 0.35m
  let pierWestJoinPt: { x: number; z: number } | null = null;
  let pierEastJoinPt: { x: number; z: number } | null = null;
  for (let i = 0; i < ringSegs; i += 1) {
    const t0 = (i / ringSegs) * Math.PI * 2;
    const t1 = ((i + 1) / ringSegs) * Math.PI * 2;
    const r0 = getIslandShoreRadiusAtAngle(t0) + shoreRingCenterOffset;
    const r1 = getIslandShoreRadiusAtAngle(t1) + shoreRingCenterOffset;
    const x0 = Math.cos(t0) * r0;
    const z0 = Math.sin(t0) * r0;
    const x1 = Math.cos(t1) * r1;
    const z1 = Math.sin(t1) * r1;
    const mx = (x0 + x1) * 0.5;
    const mz = (z0 + z1) * 0.5;
    // 桟橋入口開口（東側の陸上連絡路を塞がないよう mx < -27.0 をスキップ）
    if (mx > -40.2 && mx < -27.0 && mz > 24.5) {
      if (i === 17) pierEastJoinPt = { x: x0, z: z0 };
      if (i === 19) pierWestJoinPt = { x: x1, z: z1 };
      continue;
    }
    registerWallSegmentObb(
      collisionWorld,
      `island_shore_guard_${i}`,
      x0,
      z0,
      x1,
      z1,
      1.0,
      ISLAND_WATER_Y - 2.0,
      14.0,
    );
  }
  // 桟橋付け根レール ↔ 海岸線リング端点の接続 OBB（隙間ゼロ封鎖）
  if (pierWestJoinPt) {
    registerWallSegmentObb(
      collisionWorld,
      'island_pier_shore_join_w',
      ISLAND_PIER_RECT.minX + 0.25,
      25.6,
      pierWestJoinPt.x,
      pierWestJoinPt.z,
      1.0,
      ISLAND_WATER_Y - 2.0,
      14.0,
    );
  }
  if (pierEastJoinPt) {
    registerWallSegmentObb(
      collisionWorld,
      'island_pier_shore_join_e',
      ISLAND_PIER_RECT.maxX - 0.25,
      31.2,
      pierEastJoinPt.x,
      pierEastJoinPt.z,
      1.0,
      ISLAND_WATER_Y - 2.0,
      14.0,
    );
  }

  // ビーチ南端・西端にも穏やかな安全ガイド（海へ落ちないようにしつつ景色を邪魔しない低透過なし不可視 OBB）
  // 接地影 AO デカール（案内所・灯台・ヤシ幹根元・木箱・樽：1 DC）
  const aoGeo = trackGeo(new THREE.PlaneGeometry(1, 1));
  aoGeo.rotateX(-Math.PI * 0.5);
  const aoMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: texBundle.contactAoTex,
      transparent: true,
      opacity: 0.44,
      depthWrite: false,
    }),
  );
  const aoTotal = 2 + palmSpecs.length;
  const aoInst = new THREE.InstancedMesh(aoGeo, aoMat, aoTotal);
  aoInst.name = 'IslandContactAoDecals';
  let aoIdx = 0;
  // 案内所
  dummy.position.set(infoCx, infoBaseY + 0.03, infoCz);
  dummy.rotation.set(0, 0, 0);
  dummy.scale.set(infoW + 3.0, 1, infoD + 3.0);
  dummy.updateMatrix();
  aoInst.setMatrixAt(aoIdx++, dummy.matrix);
  // 灯台
  dummy.position.set(ISLAND_LIGHTHOUSE_POS.x, lhBaseY + 0.04, ISLAND_LIGHTHOUSE_POS.z);
  dummy.scale.set(11.5, 1, 11.5);
  dummy.updateMatrix();
  aoInst.setMatrixAt(aoIdx++, dummy.matrix);
  // ヤシ根元
  for (let i = 0; i < palmSpecs.length; i += 1) {
    const p = palmSpecs[i];
    dummy.position.set(p.x, sampleIslandGroundY(p.x, p.z) + 0.04, p.z);
    dummy.scale.set(2.4 * p.scale, 1, 2.4 * p.scale);
    dummy.updateMatrix();
    aoInst.setMatrixAt(aoIdx++, dummy.matrix);
  }
  aoInst.instanceMatrix.needsUpdate = true;
  group.add(aoInst);

  // 未使用 import 警告防止用に mergeSimpleGeometries をローカル確認ではなく削除できないので使わない場合は後で消す。
  // ここでは小さな桟橋サインベースで活用する代わりに不要ならクリーンに管理する。
  const pierSignPost = mergeSimpleGeometries([
    new THREE.BoxGeometry(0.14, 1.4, 0.14),
    (() => {
      const top = new THREE.BoxGeometry(0.95, 0.4, 0.12);
      top.translate(0, 0.65, 0);
      return top;
    })(),
  ]);
  trackGeo(pierSignPost);
  const pierSignMesh = new THREE.Mesh(pierSignPost, darkWoodMat);
  pierSignMesh.position.set(-39.1, ISLAND_PIER_Y + 0.7, 36.4);
  group.add(pierSignMesh);
  collisionWorld.upsertCollider(
    'island_pier_sign_post',
    -39.1,
    36.4,
    0.45,
    0.45,
    0,
    ISLAND_PIER_Y - 0.2,
    ISLAND_PIER_Y + 1.6,
  );

  let beamAngle = 0;

  return {
    group,
    update: (dt: number) => {
      beamAngle += Math.max(0, Math.min(0.05, dt)) * 0.62;
      beamPivot.rotation.y = beamAngle;
    },
    setNightFactor: (factor: number) => {
      const nf = Math.max(0, Math.min(1, factor));
      for (let i = 0; i < nightEmissives.length; i += 1) {
        const e = nightEmissives[i];
        e.mat.emissiveIntensity = e.day + (e.night - e.day) * nf;
      }
      haloMat.opacity = 0.06 + nf * 0.52;
      beamMat.opacity = 0.03 + nf * 0.24;
      aoMat.opacity = 0.46 - nf * 0.18;
    },
    dispose: () => {
      for (let i = 0; i < trackedGeos.length; i += 1) trackedGeos[i].dispose();
      for (let i = 0; i < trackedMats.length; i += 1) trackedMats[i].dispose();
      for (let i = 0; i < trackedTexs.length; i += 1) trackedTexs[i].dispose();
      group.removeFromParent();
    },
  };
}
