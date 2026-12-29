/**
 * PHASE 7-ZF1 (UPGRADE-ZF1-ARENA-GLB-BUILDING):
 * 竹芝ベイサイド『ZERO FRONTIER ARENA』流線型スタジアム GLB（`zf_arena_building_hq.glb`）＆透過発光文字ロゴ＆屋上スペクタクル＆受付アンドロイド。
 * - 配置座標・敷地・開放口・受付インタラクト・復帰座標・屋上3大台座は `src/vr/vrTypes.ts` (`VR_ARENA_PLACEMENT`) に厳密準拠。
 * - `zf_arena_building_hq.glb`（ホワイト曲線シェル・透明ダークブルー曲面ガラス・紫間接光・1〜2F暖色アトリウム・1F展示パビリオン＆ダイブポッド・屋上3大台座）を主役建物として非同期ロードし、
 *   読込中・失敗時のみ既存プロシージャル外観へ安全フォールバックする。
 * - 正面大アーチ内「ZERO FRONTIER / ARENA」および屋上中央「ZERO / FRONTIER」は四角い紺看板プレートを完全撤去し、
 *   完全背景透過の発光文字ロゴとして空間に浮かべる。
 * - 屋上3大台座へ15.0m守護神機（`zf_hero_mech_hq.glb`）・透過ホロ文字ロゴ・大型カッチョ立体ホロ＋周回戦闘機3機を精密合体し、
 *   1F受付カウンター内側へ案内アンドロイド（`createVrConciergeAndroid`）を常駐させる。
 * - 禁止API（カスタムシェーダ・点群・アセット直書きパス・castShadow 追加・transmission > 0・毎フレーム GC 確保）はすべてゼロ。
 */
import * as THREE from 'three';
import { getGltfLoader } from '../engine/loaders';
import type { CollisionWorld } from '../world/collisionWorld';
import { mergeSimpleGeometries } from '../world/infraGeometry';
import { PlacementRegistry } from '../world/placementHelper';
import { getOrCreateVrPbrTextures } from './vrPbrTextures';
import {
  createVrArenaBuildingModel,
  createVrHeroMechModel,
  disposeVrAssetModelEntry,
  type VrClonedModelInstance,
} from './vrAssetModels';
import {
  createVrConciergeAndroid,
  type VrConciergeAndroidHandle,
} from './vrConciergeAndroid';
import { VR_ARENA_PLACEMENT, type VrDiverRank } from './vrTypes';

export interface VrRoofMechLoaderOptions {
  readonly glbUrl?: string;
}

export interface VrArenaFacilityHandle {
  readonly group: THREE.Group;
  readonly roofMechMount: THREE.Group;
  readonly loadOptionalRoofMechGlb: (glbUrl: string) => Promise<boolean>;
  readonly setNightFactor: (factor: number) => void;
  readonly setDiverRank: (rank: VrDiverRank) => void;
  readonly update: (dt: number, playerX?: number, playerZ?: number) => void;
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

interface HoloFighterOrbitSpec {
  readonly centerX: number;
  readonly centerY: number;
  readonly centerZ: number;
  readonly radiusX: number;
  readonly radiusZ: number;
  readonly bobAmp: number;
  readonly angularSpeed: number;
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

/**
 * 上下2本の3D曲線レールから厚み付きの流線型ホワイト建築シェルリボンを生成する。
 * - 曲線が上から見て時計回り（北東 → 北西 → 正面 -X → 南西 → 南東）に進むとき、
 *   外向き法線 = tangent × up が全周で正しく外側を向く。
 * - 外面・内面・上面・下面・両端キャップを分離頂点で構成し、滑らかな曲面とシャープな建築エッジを両立する。
 */
function createSweptShellRibbonGeometry(
  topCurve: THREE.CatmullRomCurve3,
  bottomCurve: THREE.CatmullRomCurve3,
  thickness: number,
  segments: number,
  uvScaleU = 0.24,
  uvScaleV = 0.28,
): THREE.BufferGeometry {
  const outTop: THREE.Vector3[] = [];
  const outBot: THREE.Vector3[] = [];
  const inTop: THREE.Vector3[] = [];
  const inBot: THREE.Vector3[] = [];
  const arcU: number[] = [];

  const halfT = thickness * 0.5;
  const vUp = new THREE.Vector3();
  const vTan = new THREE.Vector3();
  const vOut = new THREE.Vector3();
  const prevMid = new THREE.Vector3();
  const curMid = new THREE.Vector3();
  let accLen = 0;

  for (let i = 0; i <= segments; i += 1) {
    const t = i / segments;
    const pt = topCurve.getPoint(t);
    const pb = bottomCurve.getPoint(t);
    vUp.subVectors(pt, pb);
    if (vUp.lengthSq() < 1e-6) {
      vUp.set(0, 1, 0);
    } else {
      vUp.normalize();
    }

    const tt = topCurve.getTangent(t);
    const tb = bottomCurve.getTangent(t);
    vTan.addVectors(tt, tb);
    if (vTan.lengthSq() < 1e-6) {
      vTan.set(0, 0, 1);
    } else {
      vTan.normalize();
    }

    vOut.crossVectors(vTan, vUp);
    if (vOut.lengthSq() < 1e-6) {
      vOut.set(-1, 0, 0);
    } else {
      vOut.normalize();
    }

    outTop.push(pt.clone().addScaledVector(vOut, halfT));
    outBot.push(pb.clone().addScaledVector(vOut, halfT));
    inTop.push(pt.clone().addScaledVector(vOut, -halfT));
    inBot.push(pb.clone().addScaledVector(vOut, -halfT));

    curMid.addVectors(pt, pb).multiplyScalar(0.5);
    if (i > 0) {
      accLen += curMid.distanceTo(prevMid);
    }
    prevMid.copy(curMid);
    arcU.push(accLen * uvScaleU);
  }

  const positions: number[] = [];
  const uvs: number[] = [];

  const pushTri = (
    a: THREE.Vector3,
    b: THREE.Vector3,
    c: THREE.Vector3,
    ua: number,
    va: number,
    ub: number,
    vb: number,
    uc: number,
    vc: number,
  ): void => {
    positions.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
    uvs.push(ua, va, ub, vb, uc, vc);
  };

  const pushQuad = (
    a: THREE.Vector3,
    b: THREE.Vector3,
    c: THREE.Vector3,
    d: THREE.Vector3,
    u0: number,
    u1: number,
    v0: number,
    v1: number,
  ): void => {
    pushTri(a, b, c, u0, v0, u1, v0, u1, v1);
    pushTri(a, c, d, u0, v0, u1, v1, u0, v1);
  };

  const ribbonH = Math.max(0.4, outTop[0].distanceTo(outBot[0])) * uvScaleV;
  const thickV = Math.max(0.08, thickness * uvScaleV);

  for (let i = 0; i < segments; i += 1) {
    const u0 = arcU[i];
    const u1 = arcU[i + 1];
    // 外面（外向き法線）
    pushQuad(outBot[i], outBot[i + 1], outTop[i + 1], outTop[i], u0, u1, 0, ribbonH);
    // 内面（内向き法線）
    pushQuad(inBot[i], inTop[i], inTop[i + 1], inBot[i + 1], u0, u1, 0, ribbonH);
    // 上縁面（上向き法線）
    pushQuad(outTop[i], outTop[i + 1], inTop[i + 1], inTop[i], u0, u1, 0, thickV);
    // 下縁面（下向き法線）
    pushQuad(inBot[i], inBot[i + 1], outBot[i + 1], outBot[i], u0, u1, 0, thickV);
  }

  // 始端・終端キャップ
  pushQuad(inBot[0], outBot[0], outTop[0], inTop[0], 0, thickV, 0, ribbonH);
  pushQuad(
    outBot[segments],
    inBot[segments],
    inTop[segments],
    outTop[segments],
    0,
    thickV,
    0,
    ribbonH,
  );

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  return geo;
}

/**
 * 正面 -X 向き円筒弧に沿う曲面サイン／フレームパネルを生成する（反転・歪みゼロ、左→右読み）。
 */
function createCurvedArcPlaneGeometry(
  centerX: number,
  radius: number,
  centerY: number,
  height: number,
  arcSpanRad: number,
  segU = 24,
  centerZ = 0,
): THREE.BufferGeometry {
  const halfH = height * 0.5;
  const startAngle = -Math.PI * 0.5 - arcSpanRad * 0.5;
  const vertCount = (segU + 1) * 2;
  const positions = new Float32Array(vertCount * 3);
  const normals = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const indices: number[] = [];

  for (let i = 0; i <= segU; i += 1) {
    const u = i / segU;
    const angle = startAngle + arcSpanRad * u;
    const sinA = Math.sin(angle);
    const cosA = Math.cos(angle);
    const px = centerX + sinA * radius;
    const pz = centerZ + cosA * radius;

    // 下頂点 (v = 0)
    const iBot = i * 2;
    positions[iBot * 3] = px;
    positions[iBot * 3 + 1] = centerY - halfH;
    positions[iBot * 3 + 2] = pz;
    normals[iBot * 3] = sinA;
    normals[iBot * 3 + 1] = 0;
    normals[iBot * 3 + 2] = cosA;
    uvs[iBot * 2] = u;
    uvs[iBot * 2 + 1] = 0;

    // 上頂点 (v = 1)
    const iTop = iBot + 1;
    positions[iTop * 3] = px;
    positions[iTop * 3 + 1] = centerY + halfH;
    positions[iTop * 3 + 2] = pz;
    normals[iTop * 3] = sinA;
    normals[iTop * 3 + 1] = 0;
    normals[iTop * 3 + 2] = cosA;
    uvs[iTop * 2] = u;
    uvs[iTop * 2 + 1] = 1;
  }

  for (let i = 0; i < segU; i += 1) {
    const b0 = i * 2;
    const t0 = b0 + 1;
    const b1 = b0 + 2;
    const t1 = b0 + 3;
    indices.push(b0, b1, t1, b0, t1, t0);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

/**
 * 屋上カッチョ立体ホログラム用の曲面笑顔バイザーパッチ（+Z 正面）を生成する。
 */
function createKacchoHoloVisorPatchGeometry(
  rx: number,
  ry: number,
  rz: number,
  maxYawRad: number,
  minPitchRad: number,
  maxPitchRad: number,
  segU = 18,
  segV = 10,
): THREE.BufferGeometry {
  const vertCount = (segU + 1) * (segV + 1);
  const positions = new Float32Array(vertCount * 3);
  const normals = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const indices: number[] = [];

  let ptr3 = 0;
  let ptr2 = 0;
  for (let iv = 0; iv <= segV; iv += 1) {
    const v = iv / segV;
    const pitch = minPitchRad + (maxPitchRad - minPitchRad) * v;
    const cosP = Math.cos(pitch);
    const sinP = Math.sin(pitch);

    for (let iu = 0; iu <= segU; iu += 1) {
      const u = iu / segU;
      const yaw = (u - 0.5) * 2 * maxYawRad;
      const sinY = Math.sin(yaw);
      const cosY = Math.cos(yaw);

      const nx = cosP * sinY;
      const ny = sinP;
      const nz = cosP * cosY;

      positions[ptr3] = nx * rx;
      positions[ptr3 + 1] = ny * ry;
      positions[ptr3 + 2] = nz * rz;

      const invLen = 1 / Math.hypot(nx / rx, ny / ry, nz / rz);
      normals[ptr3] = (nx / rx) * invLen;
      normals[ptr3 + 1] = (ny / ry) * invLen;
      normals[ptr3 + 2] = (nz / rz) * invLen;

      uvs[ptr2] = u;
      uvs[ptr2 + 1] = v;

      ptr3 += 3;
      ptr2 += 2;
    }
  }

  const stride = segU + 1;
  for (let iv = 0; iv < segV; iv += 1) {
    for (let iu = 0; iu < segU; iu += 1) {
      const i00 = iv * stride + iu;
      const i10 = i00 + 1;
      const i01 = i00 + stride;
      const i11 = i01 + 1;
      indices.push(i00, i10, i11, i00, i11, i01);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

/**
 * 超軽量ローポリ周回ホログラム戦闘機（+Z 機首前方・デルタ翼＋双尾翼）を生成する。
 */
function createHoloFighterGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  // 流線型機首〜胴体
  const fuselage = new THREE.ConeGeometry(0.28, 2.55, 6);
  fuselage.rotateX(Math.PI * 0.5);
  fuselage.scale(1.15, 0.52, 1.0);
  parts.push(fuselage);

  // スウェプト・デルタ主翼
  const wingShape = new THREE.Shape();
  wingShape.moveTo(0, 0.45);
  wingShape.lineTo(1.75, -0.78);
  wingShape.lineTo(1.52, -1.02);
  wingShape.lineTo(0.22, -0.72);
  wingShape.lineTo(0, -0.95);
  wingShape.lineTo(-0.22, -0.72);
  wingShape.lineTo(-1.52, -1.02);
  wingShape.lineTo(-1.75, -0.78);
  wingShape.closePath();
  const wingGeo = new THREE.ExtrudeGeometry(wingShape, {
    depth: 0.06,
    bevelEnabled: false,
  });
  wingGeo.rotateX(Math.PI * 0.5);
  wingGeo.translate(0, 0.03, 0);
  parts.push(wingGeo);

  // 外傾双垂直尾翼
  for (const side of [-1, 1] as const) {
    const fin = new THREE.BoxGeometry(0.05, 0.52, 0.72);
    fin.rotateZ(-side * 0.34);
    fin.translate(side * 0.46, 0.24, -0.86);
    parts.push(fin);
  }

  // 後方アフターバーナー光尾コーン
  const trail = new THREE.ConeGeometry(0.18, 1.4, 6);
  trail.rotateX(-Math.PI * 0.5);
  trail.translate(0, 0, -1.88);
  parts.push(trail);

  return mergeSimpleGeometries(parts, true);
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
  const halfZ = widthZ * 0.5;
  const shape = new THREE.Shape();
  shape.moveTo(-depthX * 0.4, -halfZ);
  shape.quadraticCurveTo(-depthX * 0.68, 0, -depthX * 0.4, halfZ);
  shape.lineTo(depthX * 0.42, halfZ - 0.18);
  shape.quadraticCurveTo(depthX * 0.22, 0, depthX * 0.42, -halfZ + 0.18);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: heightY,
    bevelEnabled: true,
    bevelThickness: 0.035,
    bevelSize: 0.03,
    bevelSegments: 2,
    curveSegments: 16,
  });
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
// 1. 竹芝『ZERO FRONTIER ARENA』大型流線型ガラスアリーナ＋屋上スペクタクル＋受付アンドロイド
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

  // --- 共有 PBR マテリアル群（transmission: 0 厳守、全マテリアルにテクスチャ/透過/発光を明示） ---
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
      color: 0xf6fbff,
      map: vrTex.pearlPanelMap,
      roughnessMap: vrTex.pearlPanelRoughnessMap,
      bumpMap: vrTex.pearlPanelBumpMap,
      bumpScale: 0.012,
      emissive: new THREE.Color(0x203349),
      emissiveIntensity: 0.34,
      roughness: 0.36,
      metalness: 0.12,
      envMapIntensity: 1.05,
    }),
  );

  const counterTopMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xeaf4ff,
      map: vrTex.pearlPanelMap,
      roughnessMap: vrTex.pearlPanelRoughnessMap,
      emissive: new THREE.Color(0x1f364e),
      emissiveIntensity: 0.34,
      roughness: 0.34,
      metalness: 0.16,
      envMapIntensity: 1.05,
    }),
  );

  const darkTitaniumMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x48607b,
      map: vrTex.pearlPanelMap,
      roughnessMap: vrTex.pearlPanelRoughnessMap,
      bumpMap: vrTex.pearlPanelBumpMap,
      bumpScale: 0.01,
      emissive: new THREE.Color(0x152538),
      emissiveIntensity: 0.22,
      roughness: 0.44,
      metalness: 0.26,
      envMapIntensity: 0.96,
    }),
  );

  const cleanFloorMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf4f9ff,
      map: vrTex.cleanFloorMap,
      roughnessMap: vrTex.cleanFloorRoughnessMap,
      bumpMap: vrTex.cleanFloorBumpMap,
      bumpScale: 0.01,
      emissive: new THREE.Color(0x24384e),
      emissiveIntensity: 0.28,
      roughness: 0.42,
      metalness: 0.1,
      envMapIntensity: 0.96,
    }),
  );

  const labWallMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfff5e6,
      map: vrTex.labWallMap,
      roughnessMap: vrTex.labWallRoughnessMap,
      bumpMap: vrTex.labWallBumpMap,
      bumpScale: 0.014,
      emissive: new THREE.Color(0x9a6b32),
      emissiveIntensity: 0.42,
      roughness: 0.48,
      metalness: 0.08,
      envMapIntensity: 0.92,
    }),
  );

  // 曲面ガラスカーテンウォール（iPad 60FPS のため transmission: 0 厳守・明るいアイスブルーティントで暖色アトリウムを透過）
  const facadeGlassMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x9ceeff,
      emissive: new THREE.Color(0x167aa8),
      emissiveIntensity: 0.24,
      roughness: 0.14,
      metalness: 0.12,
      transparent: true,
      opacity: 0.25,
      depthWrite: false,
      side: THREE.DoubleSide,
      envMapIntensity: 1.15,
    }),
  );

  const pavilionGlassMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xaaf2ff,
      emissive: new THREE.Color(0x147ca8),
      emissiveIntensity: 0.22,
      roughness: 0.12,
      metalness: 0.12,
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
      side: THREE.DoubleSide,
      envMapIntensity: 1.12,
    }),
  );

  const railGlassMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x96ecff,
      emissive: new THREE.Color(0x0e8ab8),
      emissiveIntensity: 0.22,
      roughness: 0.14,
      metalness: 0.1,
      transparent: true,
      opacity: 0.3,
      depthWrite: false,
      side: THREE.DoubleSide,
      envMapIntensity: 1.0,
    }),
  );

  const cyanNeonMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x6ef6ff,
      emissive: new THREE.Color(0x00e5ff),
      emissiveIntensity: 1.08,
      roughness: 0.22,
      metalness: 0.06,
    }),
  );

  const iceBlueNeonMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x7cb4ff,
      emissive: new THREE.Color(0x3a6cff),
      emissiveIntensity: 0.96,
      roughness: 0.24,
      metalness: 0.08,
    }),
  );

  const warmCoveMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffecc2,
      emissive: new THREE.Color(0xffb440),
      emissiveIntensity: 1.05,
      roughness: 0.28,
      metalness: 0.06,
    }),
  );

  const atriumWarmPanelMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfff3d8,
      map: vrTex.cleanFloorMap,
      emissive: new THREE.Color(0xffb444),
      emissiveIntensity: 0.72,
      roughness: 0.46,
      metalness: 0.06,
      envMapIntensity: 0.85,
    }),
  );

  // 正面大アーチ内 透過発光文字ロゴ（背景完全透明・紺プレート完全撤去・文字のみ空間発光）
  const logoSignMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: vrTex.arenaLogoSignMap,
      emissive: new THREE.Color(0xffffff),
      emissiveMap: vrTex.arenaLogoSignEmissiveMap,
      emissiveIntensity: 0.92,
      roughness: 0.2,
      metalness: 0.04,
      transparent: true,
      opacity: 0.98,
      alphaTest: 0.01,
      depthWrite: false,
      blending: THREE.NormalBlending,
      envMapIntensity: 0.8,
    }),
  );

  const bigVisionMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: vrTex.arenaBigVisionMap,
      emissive: new THREE.Color(0xffffff),
      emissiveMap: vrTex.arenaBigVisionEmissiveMap,
      emissiveIntensity: 0.78,
      roughness: 0.26,
      metalness: 0.06,
      envMapIntensity: 0.84,
    }),
  );

  const holoMonitorMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: vrTex.holoMonitorMap,
      emissive: new THREE.Color(0xffffff),
      emissiveMap: vrTex.holoMonitorEmissiveMap,
      emissiveIntensity: 0.92,
      roughness: 0.22,
      metalness: 0.06,
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
    }),
  );

  const holoRingCyanMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x4ef0ff,
      emissive: new THREE.Color(0x00d8ff),
      emissiveIntensity: 1.05,
      roughness: 0.22,
      metalness: 0.1,
      transparent: true,
      opacity: 0.84,
      depthWrite: false,
      blending: THREE.NormalBlending,
    }),
  );

  const holoRingBlueMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x5aa4ff,
      emissive: new THREE.Color(0x2563eb),
      emissiveIntensity: 0.96,
      roughness: 0.24,
      metalness: 0.1,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
      blending: THREE.NormalBlending,
    }),
  );

  const holoBeamMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x1ad8ff,
      transparent: true,
      opacity: 0.15,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    }),
  );

  // 屋上中央 透過ホログラム文字ロゴ（背景完全透明・紺プレート撤去・昼空高コントラスト）
  const rooftopHoloLogoMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: vrTex.rooftopHoloLogoMap,
      color: 0xffffff,
      transparent: true,
      opacity: 0.96,
      alphaTest: 0.01,
      depthWrite: false,
      blending: THREE.NormalBlending,
      side: THREE.DoubleSide,
    }),
  );

  const kacchoHoloShellMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x3edaff,
      map: vrTex.pearlPanelMap,
      emissive: new THREE.Color(0x0284c7),
      emissiveIntensity: 0.62,
      roughness: 0.3,
      metalness: 0.1,
      transparent: true,
      opacity: 0.88,
      depthWrite: true,
      blending: THREE.NormalBlending,
    }),
  );

  const kacchoHoloAccentMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x0c88d8,
      map: vrTex.pearlPanelMap,
      emissive: new THREE.Color(0x0369a1),
      emissiveIntensity: 0.56,
      roughness: 0.28,
      metalness: 0.12,
      transparent: true,
      opacity: 0.92,
      depthWrite: true,
      blending: THREE.NormalBlending,
    }),
  );

  const kacchoHoloWireMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x0c4a6e,
      wireframe: true,
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
      blending: THREE.NormalBlending,
    }),
  );

  const kacchoHoloFaceMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: vrTex.kacchoHoloFaceMap,
      transparent: true,
      opacity: 0.96,
      depthWrite: false,
      blending: THREE.NormalBlending,
    }),
  );

  const holoFighterMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x34d4ff,
      map: vrTex.pearlPanelMap,
      emissive: new THREE.Color(0x0284c7),
      emissiveIntensity: 0.68,
      roughness: 0.3,
      metalness: 0.14,
      transparent: true,
      opacity: 0.88,
      depthWrite: true,
      blending: THREE.NormalBlending,
      side: THREE.DoubleSide,
    }),
  );

  // テーマパーク周辺オブジェ（サイバー街路樹・エネルギーパイロン・ミニホロ展示スタンド）共有マテリアル群
  const darkSilverMetalMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x8fa3b8,
      map: vrTex.pearlPanelMap,
      roughnessMap: vrTex.pearlPanelRoughnessMap,
      bumpMap: vrTex.pearlPanelBumpMap,
      bumpScale: 0.008,
      emissive: new THREE.Color(0x182636),
      emissiveIntensity: 0.14,
      roughness: 0.34,
      metalness: 0.58,
      envMapIntensity: 1.08,
    }),
  );

  const crystalLeafMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xdff8ff,
      map: vrTex.pearlPanelMap,
      roughnessMap: vrTex.pearlPanelRoughnessMap,
      emissive: new THREE.Color(0x46e4ff),
      emissiveIntensity: 0.28,
      roughness: 0.16,
      metalness: 0.2,
      transparent: true,
      opacity: 0.84,
      envMapIntensity: 1.12,
    }),
  );

  const purpleNeonMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd8a8ff,
      emissive: new THREE.Color(0x9b4dff),
      emissiveIntensity: 0.58,
      roughness: 0.22,
      metalness: 0.08,
    }),
  );

  const warmWhiteIllumMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfff8eb,
      emissive: new THREE.Color(0xffe4b5),
      emissiveIntensity: 0.42,
      roughness: 0.24,
      metalness: 0.06,
    }),
  );

  const monumentPurpleRingMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd69eff,
      emissive: new THREE.Color(0xa855f7),
      emissiveIntensity: 0.85,
      roughness: 0.22,
      metalness: 0.1,
      transparent: true,
      opacity: 0.8,
      depthWrite: false,
      blending: THREE.NormalBlending,
    }),
  );

  const pylonHoloFlagMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: vrTex.pylonHoloFlagMap,
      color: 0xffffff,
      transparent: true,
      opacity: 0.9,
      alphaTest: 0.01,
      depthWrite: false,
      blending: THREE.NormalBlending,
      side: THREE.DoubleSide,
    }),
  );

  const monumentBattleBadgeMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: vrTex.monumentBattleBadgeMap,
      color: 0xffffff,
      transparent: true,
      opacity: 0.92,
      alphaTest: 0.01,
      depthWrite: false,
      blending: THREE.NormalBlending,
      side: THREE.DoubleSide,
    }),
  );

  const monumentRankingBadgeMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: vrTex.monumentRankingBadgeMap,
      color: 0xffffff,
      transparent: true,
      opacity: 0.92,
      alphaTest: 0.01,
      depthWrite: false,
      blending: THREE.NormalBlending,
      side: THREE.DoubleSide,
    }),
  );

  // =========================================================================
  // 1-A. 拡張専用フューチャーデッキ（X∈[73.8, 122.0], Z∈[15.0, 65.5], topY=0.076）
  // =========================================================================
  const deckW = deck.maxX - deck.minX;
  const deckD = deck.maxZ - deck.minZ;
  const deckCx = (deck.minX + deck.maxX) * 0.5;
  const deckCz = (deck.minZ + deck.maxZ) * 0.5;
  const deckSlabThickness = 0.38;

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

  const deckTopGeo = new THREE.BoxGeometry(deckW, deckSlabThickness, deckD);
  scaleGeometryUvs(deckTopGeo, deckW / 3.2, deckD / 3.2);
  deckTopGeo.translate(deckCx, topY - deckSlabThickness * 0.5, deckCz);
  addStaticMesh(group, deckTopGeo, deckTileMat, 'VrDeckMainSlab', true);

  const caissonTopY = topY - deckSlabThickness - 0.02;
  const caissonBottomY = -2.25;
  const caissonH = caissonTopY - caissonBottomY;
  const caissonGeo = new THREE.BoxGeometry(deckW - 0.7, caissonH, deckD - 0.7);
  scaleGeometryUvs(caissonGeo, deckW / 4.0, caissonH / 2.0);
  caissonGeo.translate(deckCx, caissonBottomY + caissonH * 0.5, deckCz);
  addStaticMesh(group, caissonGeo, seawallMat, 'VrDeckSeawallCaisson', false);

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

  // デッキ上シアン発光ガイドライン＆アプローチメダリオン（topY + 0.026 で Z-fighting 完全回避）
  const deckGlowParts: THREE.BufferGeometry[] = [];
  const stripY = topY + 0.026;
  const addDeckStrip = (cx: number, cz: number, w: number, d: number, rotY = 0): void => {
    const g = new THREE.BoxGeometry(w, 0.024, d);
    if (rotY !== 0) g.rotateY(rotY);
    g.translate(cx, stripY, cz);
    deckGlowParts.push(g);
  };
  addDeckStrip(74.15, (opening.minZ + opening.maxZ) * 0.5, 0.16, opening.maxZ - opening.minZ - 0.8);
  addDeckStrip(83.2, 42.0, 15.2, 0.14);
  addDeckStrip(83.2, 38.4, 14.0, 0.1);
  addDeckStrip(83.2, 45.6, 14.0, 0.1);
  addDeckStrip(79.35, 46.8, 13.4, 0.14, Math.PI * 0.25);
  addDeckStrip(deckCx, deck.minZ + 0.36, deckW - 1.2, 0.09);
  addDeckStrip(deckCx, deck.maxZ - 0.36, deckW - 1.2, 0.09);
  addDeckStrip(deck.maxX - 0.36, deckCz, 0.09, deckD - 1.2);
  addDeckStrip(deck.minX + 0.36, (deck.minZ + opening.minZ) * 0.5, 0.09, opening.minZ - deck.minZ - 0.8);
  addDeckStrip(deck.minX + 0.36, (opening.maxZ + deck.maxZ) * 0.5, 0.09, deck.maxZ - opening.maxZ - 0.8);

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
  // 1-B. 外周シアン強化ガラス手すり＆全周コライダー（西側 Z∈[45.2, 58.0] 開放厳守）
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
    { id: 'vr_arena_rail_west_south', x0: deck.minX + 0.14, z0: opening.maxZ + 0.12, x1: deck.minX + 0.14, z1: deck.maxZ - 0.14 },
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

    const topBar = new THREE.BoxGeometry(len, 0.065, 0.085);
    scaleGeometryUvs(topBar, len * 0.5, 0.25);
    if (rotY !== 0) topBar.rotateY(rotY);
    topBar.translate(cx, topY + railHeight, cz);
    railMetalParts.push(topBar);

    const kickCurb = new THREE.BoxGeometry(len, 0.12, 0.16);
    scaleGeometryUvs(kickCurb, len * 0.5, 0.25);
    if (rotY !== 0) kickCurb.rotateY(rotY);
    kickCurb.translate(cx, topY + 0.06, cz);
    railMetalParts.push(kickCurb);

    const ledStrip = new THREE.BoxGeometry(len - 0.16, 0.024, 0.036);
    if (rotY !== 0) ledStrip.rotateY(rotY);
    ledStrip.translate(cx, topY + railHeight - 0.058, cz);
    railLedParts.push(ledStrip);

    const glassPanel = new THREE.BoxGeometry(len - 0.18, railHeight - 0.24, 0.028);
    if (rotY !== 0) glassPanel.rotateY(rotY);
    glassPanel.translate(cx, topY + 0.14 + (railHeight - 0.24) * 0.5, cz);
    railGlassParts.push(glassPanel);

    const postCount = Math.max(2, Math.round(len / 2.6) + 1);
    for (let p = 0; p < postCount; p += 1) {
      const t = p / (postCount - 1);
      railPostCoords.push([run.x0 + dx * t, topY, run.z0 + dz * t]);
    }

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
  // 1-C. 大型流線型フラッグシップアリーナ本体（中心 (105.0, topY, 42.0)、正面 -X 向き）
  // =========================================================================
  const arenaGroup = new THREE.Group();
  arenaGroup.name = 'ZeroFrontierArenaBuilding';
  arenaGroup.position.set(bld.centerX, topY, bld.centerZ);
  group.add(arenaGroup);

  // 新スタジアム GLB（zf_arena_building_hq.glb）読込中・失敗時のみ表示する既存プロシージャル外殻コンテナ
  const proceduralExteriorGroup = new THREE.Group();
  proceduralExteriorGroup.name = 'VrArenaProceduralFallbackShell';
  arenaGroup.add(proceduralExteriorGroup);

  // ワイド化スタジアム GLB 実測 1F フットプリント準拠 OBB コライダー 3 分割：
  // 1) スタジアム主躯体（X∈[96.40, 111.86], Z∈[24.90, 56.40]）：受付カウンター内側〜正面大アーチ開口 (X∈[92.8, 96.4], Z∈[34.1, 49.6]) を完全開放
  registerBoxCollider(
    bld.id,
    104.13,
    40.65,
    15.46,
    31.5,
    topY,
    topY + 16.5,
    0,
  );
  // 2) 1F 左手前（北側 -Z）VR ダイブポッド展示パビリオン実測フットプリント（X∈[93.00, 96.60], Z∈[25.10, 34.05]）
  registerBoxCollider(
    'vr_arena_dive_pavilion_north',
    94.8,
    29.58,
    3.6,
    8.95,
    topY,
    topY + 4.2,
    0,
  );
  // 3) 1F 右奥（南側 +Z）ガラスラウンジ実測フットプリント（X∈[94.85, 97.60], Z∈[49.70, 56.35]）
  registerBoxCollider(
    'vr_arena_dive_pavilion_south',
    96.22,
    53.03,
    2.75,
    6.65,
    topY,
    topY + 4.0,
    0,
  );

  // --- (i) 多層交差ホワイト曲線シェル＆流線型リボンフレーム群 ---
  const pearlShellParts: THREE.BufferGeometry[] = [];
  const cyanTubeParts: THREE.BufferGeometry[] = [];
  const iceBlueTubeParts: THREE.BufferGeometry[] = [];

  // ヘルパー: 曲線リボン＋上下シアン/アイスブルー発光ネオンチューブをセットで追加
  const addRibbonWithNeon = (
    topPts: THREE.Vector3[],
    botPts: THREE.Vector3[],
    thickness: number,
    segs: number,
    topNeonColor: 'cyan' | 'ice' | 'none',
    botNeonColor: 'cyan' | 'ice' | 'none',
    neonRadius = 0.095,
  ): void => {
    const topCurve = new THREE.CatmullRomCurve3(topPts);
    const botCurve = new THREE.CatmullRomCurve3(botPts);
    pearlShellParts.push(createSweptShellRibbonGeometry(topCurve, botCurve, thickness, segs));

    const pushEdgeTube = (
      curve: THREE.CatmullRomCurve3,
      yOffset: number,
      kind: 'cyan' | 'ice',
    ): void => {
      const edgePts: THREE.Vector3[] = [];
      const steps = Math.max(18, Math.round(segs * 0.75));
      const vUp = new THREE.Vector3(0, 1, 0);
      const vTan = new THREE.Vector3();
      const vOut = new THREE.Vector3();
      for (let i = 0; i <= steps; i += 1) {
        const u = i / steps;
        const p = curve.getPoint(u);
        vTan.copy(curve.getTangent(u)).normalize();
        vOut.crossVectors(vTan, vUp);
        if (vOut.lengthSq() < 1e-6) vOut.set(-1, 0, 0);
        else vOut.normalize();
        edgePts.push(
          new THREE.Vector3(
            p.x + vOut.x * (thickness * 0.5 + 0.055),
            p.y + yOffset,
            p.z + vOut.z * (thickness * 0.5 + 0.055),
          ),
        );
      }
      const tubeGeo = new THREE.TubeGeometry(
        new THREE.CatmullRomCurve3(edgePts),
        steps,
        neonRadius,
        7,
        false,
      );
      if (kind === 'cyan') cyanTubeParts.push(tubeGeo);
      else iceBlueTubeParts.push(tubeGeo);
    };

    if (topNeonColor !== 'none') pushEdgeTube(topCurve, 0.04, topNeonColor);
    if (botNeonColor !== 'none') pushEdgeTube(botCurve, -0.04, botNeonColor);
  };

  // リボン1: 上部大冠クラウンシェル（正面 -X は Y=11.4m へ優雅に下げ屋上15m守護神機への視線を完全開放、後方は Y=15.4m へ雄大に反り上がる）
  addRibbonWithNeon(
    [
      new THREE.Vector3(11.8, 14.8, -14.8),
      new THREE.Vector3(2.2, 14.3, -15.6),
      new THREE.Vector3(-7.6, 13.4, -14.8),
      new THREE.Vector3(-10.1, 12.1, -9.2),
      new THREE.Vector3(-10.4, 11.4, 0.0),
      new THREE.Vector3(-10.1, 12.1, 8.8),
      new THREE.Vector3(-7.6, 13.4, 14.4),
      new THREE.Vector3(2.2, 14.3, 15.0),
      new THREE.Vector3(11.8, 14.8, 14.2),
    ],
    [
      new THREE.Vector3(11.6, 12.2, -14.6),
      new THREE.Vector3(2.2, 11.9, -15.4),
      new THREE.Vector3(-7.4, 11.1, -14.5),
      new THREE.Vector3(-9.9, 10.2, -9.0),
      new THREE.Vector3(-10.2, 9.75, 0.0),
      new THREE.Vector3(-9.9, 10.2, 8.6),
      new THREE.Vector3(-7.4, 11.1, 14.1),
      new THREE.Vector3(2.2, 11.9, 14.8),
      new THREE.Vector3(11.6, 12.2, 14.0),
    ],
    0.85,
    44,
    'cyan',
    'ice',
    0.105,
  );

  // リボン2: うねり交差ホワイトシェル A（正面中央ロゴ下を優雅にフレーミングし両翼へ上昇）
  addRibbonWithNeon(
    [
      new THREE.Vector3(11.6, 6.4, -14.9),
      new THREE.Vector3(3.4, 9.4, -15.8),
      new THREE.Vector3(-6.8, 10.2, -14.6),
      new THREE.Vector3(-10.35, 8.2, -7.8),
      new THREE.Vector3(-10.75, 6.15, 0.0),
      new THREE.Vector3(-10.45, 7.9, 7.6),
      new THREE.Vector3(-6.6, 10.4, 14.2),
      new THREE.Vector3(3.4, 9.2, 15.1),
      new THREE.Vector3(11.6, 6.6, 14.3),
    ],
    [
      new THREE.Vector3(11.5, 4.3, -14.8),
      new THREE.Vector3(3.4, 7.2, -15.6),
      new THREE.Vector3(-6.8, 8.1, -14.5),
      new THREE.Vector3(-10.35, 6.55, -7.8),
      new THREE.Vector3(-10.75, 5.1, 0.0),
      new THREE.Vector3(-10.45, 6.35, 7.6),
      new THREE.Vector3(-6.6, 8.3, 14.1),
      new THREE.Vector3(3.4, 7.0, 15.0),
      new THREE.Vector3(11.5, 4.5, 14.2),
    ],
    0.72,
    44,
    'ice',
    'cyan',
    0.09,
  );

  // リボン3: 逆位相交差ホワイトシェル B（正面中央ロゴの上辺をアーチ状に美しくフレーミング）
  addRibbonWithNeon(
    [
      new THREE.Vector3(11.7, 10.8, -14.7),
      new THREE.Vector3(2.8, 7.6, -15.5),
      new THREE.Vector3(-7.4, 5.4, -14.5),
      new THREE.Vector3(-10.5, 7.35, -7.4),
      new THREE.Vector3(-10.85, 10.35, 0.0),
      new THREE.Vector3(-10.5, 7.35, 7.4),
      new THREE.Vector3(-7.4, 5.4, 14.1),
      new THREE.Vector3(2.8, 7.6, 14.9),
      new THREE.Vector3(11.7, 10.8, 14.1),
    ],
    [
      new THREE.Vector3(11.6, 8.8, -14.6),
      new THREE.Vector3(2.8, 5.8, -15.4),
      new THREE.Vector3(-7.4, 3.85, -14.4),
      new THREE.Vector3(-10.5, 6.0, -7.4),
      new THREE.Vector3(-10.85, 9.15, 0.0),
      new THREE.Vector3(-10.5, 6.0, 7.4),
      new THREE.Vector3(-7.4, 3.85, 14.0),
      new THREE.Vector3(2.8, 5.8, 14.8),
      new THREE.Vector3(11.6, 8.8, 14.0),
    ],
    0.66,
    44,
    'cyan',
    'none',
    0.082,
  );

  // リボン4: 1階基壇ポディウム＆両翼グランドスカートの流線型ベースバンド
  addRibbonWithNeon(
    [
      new THREE.Vector3(11.8, 2.2, -14.9),
      new THREE.Vector3(2.5, 2.0, -15.6),
      new THREE.Vector3(-8.2, 1.5, -14.8),
    ],
    [
      new THREE.Vector3(11.8, 0.0, -15.0),
      new THREE.Vector3(2.5, 0.0, -15.7),
      new THREE.Vector3(-8.2, 0.0, -14.9),
    ],
    0.92,
    18,
    'ice',
    'none',
    0.072,
  );
  addRibbonWithNeon(
    [
      new THREE.Vector3(-8.2, 1.5, 14.4),
      new THREE.Vector3(2.5, 2.0, 15.0),
      new THREE.Vector3(11.8, 2.2, 14.3),
    ],
    [
      new THREE.Vector3(-8.2, 0.0, 14.5),
      new THREE.Vector3(2.5, 0.0, 15.1),
      new THREE.Vector3(11.8, 0.0, 14.4),
    ],
    0.92,
    18,
    'ice',
    'none',
    0.072,
  );

  // 側面＆後面の重厚な曲面エンクロージャーシェル（どの角度から見ても薄っぺらくない大建築量感）
  const rearDomeShell = new THREE.CylinderGeometry(
    14.6,
    15.0,
    14.2,
    28,
    1,
    true,
    Math.PI * 0.04,
    Math.PI * 0.92,
  );
  rearDomeShell.scale(0.36, 1.0, 1.0);
  rearDomeShell.translate(7.0, 7.15, -0.3);
  scaleGeometryUvs(rearDomeShell, 5.2, 3.2);
  pearlShellParts.push(rearDomeShell);

  // 南北の曲面サイドシェル壁（ガラスファサード後方 X∈[-5.0, +11.4] を滑らかに包む）
  const northSideWall = new THREE.BoxGeometry(16.6, 13.6, 0.9);
  scaleGeometryUvs(northSideWall, 4.2, 3.0);
  northSideWall.translate(3.2, 6.85, -14.7);
  pearlShellParts.push(northSideWall);

  const southSideWall = new THREE.BoxGeometry(16.6, 13.6, 0.9);
  scaleGeometryUvs(southSideWall, 4.2, 3.0);
  southSideWall.translate(3.2, 6.85, 14.1);
  pearlShellParts.push(southSideWall);

  // 屋上メインテラス床スラブ（前面側 Y=13.55m、後方エアロクレスト Y=15.3m へ段差造形）
  const roofTerraceSlab = new THREE.BoxGeometry(20.6, 0.55, 29.2);
  scaleGeometryUvs(roofTerraceSlab, 5.0, 7.0);
  roofTerraceSlab.translate(0.9, 13.32, -0.3);
  pearlShellParts.push(roofTerraceSlab);

  // 屋上後方の流線型エアロバッククレスト（15m守護神機＆ホログラムの背景を美しく引き締める曲面ウィング）
  const rearCrestShape = new THREE.Shape();
  rearCrestShape.moveTo(3.2, 13.55);
  rearCrestShape.quadraticCurveTo(8.2, 16.05, 12.4, 15.15);
  rearCrestShape.lineTo(12.2, 13.55);
  rearCrestShape.closePath();
  const rearCrestGeo = new THREE.ExtrudeGeometry(rearCrestShape, {
    depth: 27.6,
    bevelEnabled: true,
    bevelThickness: 0.22,
    bevelSize: 0.16,
    bevelSegments: 2,
    curveSegments: 14,
  });
  rearCrestGeo.translate(0, 0, -14.1);
  scaleGeometryUvs(rearCrestGeo, 0.24, 0.24);
  pearlShellParts.push(rearCrestGeo);

  // グランドエントランス曲面大ゲートアーチ＆ウェルカムキャノピー（正面中央 Z∈[-6.4, +6.4]）
  // 上縁をわずかに後方へセットバックすることで前面法線が下向きに落ち込まず、空光を受けて明るい白アーチに発色する
  const entranceCanopyTop = [
    new THREE.Vector3(-10.8, 0.25, -6.45),
    new THREE.Vector3(-13.45, 3.85, -5.95),
    new THREE.Vector3(-13.95, 5.55, -3.35),
    new THREE.Vector3(-14.1, 5.95, 0.0),
    new THREE.Vector3(-13.95, 5.55, 3.35),
    new THREE.Vector3(-13.45, 3.85, 5.95),
    new THREE.Vector3(-10.8, 0.25, 6.45),
  ];
  const entranceCanopyBot = [
    new THREE.Vector3(-10.8, 0.0, -5.65),
    new THREE.Vector3(-13.55, 3.35, -5.3),
    new THREE.Vector3(-14.08, 4.92, -3.0),
    new THREE.Vector3(-14.24, 5.28, 0.0),
    new THREE.Vector3(-14.08, 4.92, 3.0),
    new THREE.Vector3(-13.55, 3.35, 5.3),
    new THREE.Vector3(-10.8, 0.0, 5.65),
  ];
  addRibbonWithNeon(
    entranceCanopyTop,
    entranceCanopyBot,
    1.55,
    30,
    'cyan',
    'ice',
    0.088,
  );

  // エントランス大キャノピー上面の曲面庇スラブ（受付カウンター頭上 X∈[-14.1, -10.5] を優雅に覆う）
  const entranceAwningGeo = new THREE.BoxGeometry(3.6, 0.32, 10.8);
  scaleGeometryUvs(entranceAwningGeo, 1.4, 3.6);
  entranceAwningGeo.translate(-12.2, 5.45, 0);
  pearlShellParts.push(entranceAwningGeo);

  // 屋上後方クレスト縁取りシアンネオン
  const rearCrestNeonCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(11.6, 15.32, -13.6),
    new THREE.Vector3(10.8, 15.88, -6.8),
    new THREE.Vector3(10.4, 16.05, 0.0),
    new THREE.Vector3(10.8, 15.88, 6.8),
    new THREE.Vector3(11.6, 15.32, 13.6),
  ]);
  cyanTubeParts.push(new THREE.TubeGeometry(rearCrestNeonCurve, 32, 0.09, 7, false));

  addStaticMesh(
    proceduralExteriorGroup,
    mergeSimpleGeometries(pearlShellParts, true),
    pearlPanelMat,
    'VrArenaPearlAeroShells',
    true,
  );
  addStaticMesh(
    proceduralExteriorGroup,
    mergeSimpleGeometries(cyanTubeParts, true),
    cyanNeonMat,
    'VrArenaCyanNeonRibbons',
  );
  addStaticMesh(
    proceduralExteriorGroup,
    mergeSimpleGeometries(iceBlueTubeParts, true),
    iceBlueNeonMat,
    'VrArenaIceBlueNeonRibbons',
  );

  // --- (ii) ワイド曲面ガラスカーテンウォール（transmission: 0）＋精密アルミマリオン ---
  const facadeRadius = 27.2;
  const facadeArcAngle = 1.02; // 約 27.6m 幅の圧巻の曲面ガラスファサード
  const facadeHeight = 12.2;
  const facadeCenterX = -10.2 + facadeRadius;

  const facadeGlassGeo = new THREE.CylinderGeometry(
    facadeRadius,
    facadeRadius,
    facadeHeight,
    30,
    1,
    true,
    -Math.PI * 0.5 - facadeArcAngle * 0.5,
    facadeArcAngle,
  );
  facadeGlassGeo.translate(facadeCenterX, facadeHeight * 0.5 + 0.08, 0);
  addStaticMesh(proceduralExteriorGroup, facadeGlassGeo, facadeGlassMat, 'VrArenaCurvedGlassFacade');

  const mullionParts: THREE.BufferGeometry[] = [];
  const verticalMullionCount = 15;
  for (let m = 0; m < verticalMullionCount; m += 1) {
    const t = m / (verticalMullionCount - 1);
    const angle = -Math.PI * 0.5 - facadeArcAngle * 0.5 + facadeArcAngle * t;
    const mx = facadeCenterX + Math.sin(angle) * (facadeRadius + 0.05);
    const mz = Math.cos(angle) * (facadeRadius + 0.05);
    const post = new THREE.BoxGeometry(0.11, facadeHeight + 0.12, 0.14);
    post.rotateY(angle + Math.PI * 0.5);
    post.translate(mx, facadeHeight * 0.5 + 0.08, mz);
    mullionParts.push(post);
  }
  const transomYs = [0.16, 4.55, 8.55, 11.95];
  for (let r = 0; r < transomYs.length; r += 1) {
    const ty = transomYs[r];
    const pts: THREE.Vector3[] = [];
    for (let s = 0; s <= 20; s += 1) {
      const a = -Math.PI * 0.5 - facadeArcAngle * 0.5 + facadeArcAngle * (s / 20);
      pts.push(
        new THREE.Vector3(
          facadeCenterX + Math.sin(a) * (facadeRadius + 0.06),
          ty,
          Math.cos(a) * (facadeRadius + 0.06),
        ),
      );
    }
    mullionParts.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.065, 6, false));
  }
  addStaticMesh(
    proceduralExteriorGroup,
    mergeSimpleGeometries(mullionParts, true),
    darkTitaniumMat,
    'VrArenaFacadeMullions',
  );

  // --- (iii) 3層吹き抜け暖色アトリウム内部奥行き構造（フォールバック用） ---
  const interiorFloorParts: THREE.BufferGeometry[] = [];
  // 1F グランドコンコース床（デッキ topY から +0.032m 分離）
  const lobbyFloor1F = new THREE.BoxGeometry(19.4, 0.04, 27.6);
  scaleGeometryUvs(lobbyFloor1F, 6.2, 8.8);
  lobbyFloor1F.translate(-0.2, 0.052, -0.2);
  interiorFloorParts.push(lobbyFloor1F);

  // 2F & 3F 観覧テラス風メザニン床スラブ（馬蹄型吹き抜け構造）
  const mezzanineYs = [4.55, 8.55];
  for (let lv = 0; lv < mezzanineYs.length; lv += 1) {
    const my = mezzanineYs[lv];
    const backDeck = new THREE.BoxGeometry(7.2, 0.34, 27.2);
    scaleGeometryUvs(backDeck, 2.6, 8.8);
    backDeck.translate(5.8, my, -0.2);
    interiorFloorParts.push(backDeck);

    const northTerrace = new THREE.BoxGeometry(11.4, 0.34, 6.0);
    scaleGeometryUvs(northTerrace, 3.6, 2.0);
    northTerrace.translate(-2.4, my, -10.4);
    interiorFloorParts.push(northTerrace);

    const southTerrace = new THREE.BoxGeometry(11.4, 0.34, 6.0);
    scaleGeometryUvs(southTerrace, 3.6, 2.0);
    southTerrace.translate(-2.4, my, 10.0);
    interiorFloorParts.push(southTerrace);

    // ガラス手すり沿いの前側曲面キャットウォーク（ガラス越しに多層感を生む）
    const frontBalcony = new THREE.BoxGeometry(2.4, 0.28, 15.2);
    scaleGeometryUvs(frontBalcony, 1.0, 5.0);
    frontBalcony.translate(-6.4, my, -0.2);
    interiorFloorParts.push(frontBalcony);
  }
  addStaticMesh(
    proceduralExteriorGroup,
    mergeSimpleGeometries(interiorFloorParts, true),
    cleanFloorMat,
    'VrArenaAtriumMultiLevelFloors',
  );

  // 2F・3F 観覧テラスの透明ガラス手すり
  const mezGlassParts: THREE.BufferGeometry[] = [];
  for (let lv = 0; lv < mezzanineYs.length; lv += 1) {
    const gy = mezzanineYs[lv] + 0.72;
    const gBack = new THREE.BoxGeometry(0.04, 1.02, 14.8);
    gBack.translate(2.22, gy, -0.2);
    mezGlassParts.push(gBack);
    const gNorth = new THREE.BoxGeometry(10.8, 1.02, 0.04);
    gNorth.translate(-2.4, gy, -7.42);
    mezGlassParts.push(gNorth);
    const gSouth = new THREE.BoxGeometry(10.8, 1.02, 0.04);
    gSouth.translate(-2.4, gy, 7.02);
    mezGlassParts.push(gSouth);
    const gFront = new THREE.BoxGeometry(0.04, 1.02, 14.8);
    gFront.translate(-7.56, gy, -0.2);
    mezGlassParts.push(gFront);
  }
  addStaticMesh(
    proceduralExteriorGroup,
    mergeSimpleGeometries(mezGlassParts, true),
    railGlassMat,
    'VrArenaAtriumBalustrades',
  );

  // 2F・3F 温白色〜アンバー間接照明コーブ＆天井暖色リブ＆エントランス軒下ダウンライト帯
  const warmCoveParts: THREE.BufferGeometry[] = [];
  for (let lv = 0; lv < mezzanineYs.length; lv += 1) {
    const cy = mezzanineYs[lv] - 0.16;
    const cFront = new THREE.BoxGeometry(0.22, 0.16, 25.4);
    cFront.translate(-7.62, cy, -0.2);
    warmCoveParts.push(cFront);

    const cBack = new THREE.BoxGeometry(0.18, 0.14, 15.2);
    cBack.translate(2.14, cy, -0.2);
    warmCoveParts.push(cBack);

    const cNorth = new THREE.BoxGeometry(10.8, 0.12, 0.18);
    cNorth.translate(-2.4, cy, -7.35);
    warmCoveParts.push(cNorth);

    const cSouth = new THREE.BoxGeometry(10.8, 0.12, 0.18);
    cSouth.translate(-2.4, cy, 6.95);
    warmCoveParts.push(cSouth);
  }
  // 天井暖色間接照明ライトバー 4 本
  for (const cz of [-8.2, -2.8, 2.6, 8.0]) {
    const ceilBar = new THREE.BoxGeometry(12.2, 0.14, 0.34);
    ceilBar.translate(-1.2, 12.15, cz);
    warmCoveParts.push(ceilBar);
  }
  // エントランス庇下面の温白色ウェルカムライトストリップ
  for (const cz of [-3.6, 0.0, 3.6]) {
    const soffitBar = new THREE.BoxGeometry(2.6, 0.06, 0.24);
    soffitBar.translate(-12.2, 5.26, cz);
    warmCoveParts.push(soffitBar);
  }
  addStaticMesh(
    proceduralExteriorGroup,
    mergeSimpleGeometries(warmCoveParts, true),
    warmCoveMat,
    'VrArenaWarmAtriumLighting',
  );

  // 吹き抜け内部の彫刻的デザイン柱 4 本＋暖色バックライト装飾壁
  const labInteriorParts: THREE.BufferGeometry[] = [];
  const backWall = new THREE.BoxGeometry(0.5, 13.0, 27.6);
  scaleGeometryUvs(backWall, 6.5, 3.2);
  backWall.translate(9.1, 6.55, -0.2);
  labInteriorParts.push(backWall);

  const atriumColCoords: ReadonlyArray<readonly [number, number]> = [
    [-4.8, -7.4],
    [-4.8, 7.0],
    [2.1, -7.4],
    [2.1, 7.0],
  ];
  for (let i = 0; i < atriumColCoords.length; i += 1) {
    const [cx, cz] = atriumColCoords[i];
    const colGeo = new THREE.CylinderGeometry(0.44, 0.58, 12.8, 12);
    scaleGeometryUvs(colGeo, 1.5, 3.0);
    colGeo.translate(cx, 6.42, cz);
    labInteriorParts.push(colGeo);
  }
  addStaticMesh(
    proceduralExteriorGroup,
    mergeSimpleGeometries(labInteriorParts, true),
    labWallMat,
    'VrArenaAtriumColumnsAndBackWall',
  );

  // 2F・3F 奥の暖色間接発光インテリアパネル帯（ガラス越しに館内の明るさと奥行きを演出）
  const warmPanelParts: THREE.BufferGeometry[] = [];
  for (const py of [2.4, 6.6, 10.4]) {
    const stripPanel = new THREE.BoxGeometry(0.18, 2.1, 22.8);
    scaleGeometryUvs(stripPanel, 6.0, 1.0);
    stripPanel.translate(8.68, py, -0.2);
    warmPanelParts.push(stripPanel);
  }
  addStaticMesh(
    proceduralExteriorGroup,
    mergeSimpleGeometries(warmPanelParts, true),
    atriumWarmPanelMat,
    'VrArenaWarmInteriorPanels',
  );

  // 2F 吹き抜け背面ホログラムモニター 2 基（ガラス越し視認・フォールバック用）
  for (const [idx, mz] of [
    [0, -4.4],
    [1, 4.0],
  ] as const) {
    const mon = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(3.8, 2.3)), holoMonitorMat);
    mon.name = `VrArenaInteriorHoloMonitor_${idx}`;
    mon.position.set(8.46, 6.6, mz);
    mon.rotation.y = -Math.PI * 0.5;
    mon.castShadow = false;
    proceduralExteriorGroup.add(mon);
  }

  // --- (iv) 正面大アーチ内側上部 透過発光文字ロゴ「ZERO FRONTIER / ARENA」 ---
  // 四角い紺看板プレート・上下枠を完全撤去し、ワイド化スタジアム GLB 正面大アーチ内側上部
  // （暗い曲面ガラス＆紫アッパー光の前面、Y∈[10.27, 12.89], 干渉頂点0・最小クリアランス +0.258m）へ文字だけを空間浮遊させる。
  const signArcRadius = 25.0;
  const signApexX = -10.65;
  const signCenterZ = -1.288; // ワイド化 GLB 正面中央 (rawX=0) に完全一致
  const signCenterY = 11.58;
  const signArcSpan = 0.39; // 弧長約 9.75m × 高さ 2.62m（ワイド化アーチに堂々と調和）
  const signFaceGeo = createCurvedArcPlaneGeometry(
    signApexX + signArcRadius,
    signArcRadius,
    signCenterY,
    2.62,
    signArcSpan,
    26,
    signCenterZ,
  );
  const signFaceMesh = addStaticMesh(
    arenaGroup,
    signFaceGeo,
    logoSignMat,
    'VrArenaIntegratedLogoFace',
  );
  signFaceMesh.renderOrder = 3;

  // --- (v) 1階エントランス脇 ガラス張り「VRダイブポッド展示パビリオン」左右2棟（計4基展示） ---
  // 北棟: World X∈[90.8, 94.2], Z∈[27.2, 35.4] / 南棟: World X∈[90.8, 94.2], Z∈[48.6, 56.2]
  // 中央エントランス動線 Z∈[35.4, 48.6] (幅 13.2m) を完全に開放しつつショーケース感を実現
  interface DivePavilionSpec {
    readonly localCenterZ: number;
    readonly widthZ: number;
    readonly podOffsetsZ: readonly [number, number];
  }
  const pavilionSpecs: readonly DivePavilionSpec[] = [
    {
      localCenterZ: -10.7, // World Z = 31.3 (Z∈[27.2, 35.4])
      widthZ: 8.2,
      podOffsetsZ: [-2.05, 2.05],
    },
    {
      localCenterZ: 10.4, // World Z = 52.4 (Z∈[48.6, 56.2])
      widthZ: 7.6,
      podOffsetsZ: [-1.85, 1.85],
    },
  ];

  const pavWhiteParts: THREE.BufferGeometry[] = [];
  const pavDarkParts: THREE.BufferGeometry[] = [];
  const pavGlassParts: THREE.BufferGeometry[] = [];
  const pavNeonParts: THREE.BufferGeometry[] = [];

  const podOuterRings: THREE.Mesh[] = [];
  const podInnerRings: THREE.Mesh[] = [];

  const podBaseGeo = trackGeo(new THREE.CylinderGeometry(1.06, 1.18, 0.16, 20));
  const podGlowCircleGeo = trackGeo(new THREE.RingGeometry(0.9, 1.12, 28));
  podGlowCircleGeo.rotateX(-Math.PI * 0.5);
  const podShellArcGeo = trackGeo(
    scaleGeometryUvs(
      new THREE.CylinderGeometry(0.9, 0.98, 2.28, 18, 1, true, Math.PI * 0.58, Math.PI * 0.84),
      1.5,
      1.5,
    ),
  );
  const podSeatGeo = trackGeo(scaleGeometryUvs(new THREE.BoxGeometry(0.68, 0.42, 0.62), 0.6, 0.5));
  const podBackrestGeo = trackGeo(
    scaleGeometryUvs(new THREE.BoxGeometry(0.64, 0.88, 0.15), 0.6, 0.8),
  );
  const podRingOuterGeo = trackGeo(new THREE.TorusGeometry(1.0, 0.03, 8, 30));
  const podRingInnerGeo = trackGeo(new THREE.TorusGeometry(0.78, 0.022, 8, 26));

  const pavCenterLocalX = -12.5; // World X = 92.5 (X∈[90.8, 94.2])
  const pavDepthX = 3.4;
  const pavHeightY = 4.25;

  let podSerial = 0;
  for (let p = 0; p < pavilionSpecs.length; p += 1) {
    const pv = pavilionSpecs[p];
    const cz = pv.localCenterZ;
    const wz = pv.widthZ;

    // パビリオン基壇フロア
    const plinth = new THREE.BoxGeometry(pavDepthX, 0.22, wz);
    scaleGeometryUvs(plinth, 1.4, wz * 0.4);
    plinth.translate(pavCenterLocalX, 0.11, cz);
    pavDarkParts.push(plinth);

    // パビリオン流線型ホワイト庇ルーフ
    const roof = new THREE.BoxGeometry(pavDepthX + 0.34, 0.34, wz + 0.32);
    scaleGeometryUvs(roof, 1.6, wz * 0.4);
    roof.translate(pavCenterLocalX - 0.12, pavHeightY, cz);
    pavWhiteParts.push(roof);

    // コーナーフレーム支柱 4 本
    const postOffsets: ReadonlyArray<readonly [number, number]> = [
      [pavCenterLocalX - pavDepthX * 0.5 + 0.08, cz - wz * 0.5 + 0.08],
      [pavCenterLocalX - pavDepthX * 0.5 + 0.08, cz + wz * 0.5 - 0.08],
      [pavCenterLocalX + pavDepthX * 0.5 - 0.08, cz - wz * 0.5 + 0.08],
      [pavCenterLocalX + pavDepthX * 0.5 - 0.08, cz + wz * 0.5 - 0.08],
    ];
    for (let k = 0; k < postOffsets.length; k += 1) {
      const [px, pz] = postOffsets[k];
      const post = new THREE.BoxGeometry(0.14, pavHeightY - 0.22, 0.14);
      post.translate(px, 0.22 + (pavHeightY - 0.22) * 0.5, pz);
      pavDarkParts.push(post);
    }

    // 3面透明ガラスショーケース壁（前面 -X ＆ 両側面 ±Z）
    const glassH = pavHeightY - 0.44;
    const glassMidY = 0.24 + glassH * 0.5;
    const frontG = new THREE.BoxGeometry(0.04, glassH, wz - 0.24);
    frontG.translate(pavCenterLocalX - pavDepthX * 0.5 + 0.06, glassMidY, cz);
    pavGlassParts.push(frontG);

    const northG = new THREE.BoxGeometry(pavDepthX - 0.24, glassH, 0.04);
    northG.translate(pavCenterLocalX, glassMidY, cz - wz * 0.5 + 0.06);
    pavGlassParts.push(northG);

    const southG = new THREE.BoxGeometry(pavDepthX - 0.24, glassH, 0.04);
    southG.translate(pavCenterLocalX, glassMidY, cz + wz * 0.5 - 0.06);
    pavGlassParts.push(southG);

    // ルーフ縁＆基壇縁シアン発光ストリップ
    const roofLedFront = new THREE.BoxGeometry(0.06, 0.06, wz + 0.36);
    roofLedFront.translate(pavCenterLocalX - pavDepthX * 0.5 - 0.28, pavHeightY - 0.02, cz);
    pavNeonParts.push(roofLedFront);

    const baseLedFront = new THREE.BoxGeometry(0.05, 0.045, wz + 0.06);
    baseLedFront.translate(pavCenterLocalX - pavDepthX * 0.5 - 0.02, 0.21, cz);
    pavNeonParts.push(baseLedFront);

    // パビリオン内部の VR ダイブポッド 2 基（フォールバック外観用）
    for (let j = 0; j < pv.podOffsetsZ.length; j += 1) {
      podSerial += 1;
      const podGroup = new THREE.Group();
      podGroup.name = `VrExhibitionDivePod_${podSerial}`;
      podGroup.position.set(pavCenterLocalX + 0.12, 0.224, cz + pv.podOffsetsZ[j]);
      podGroup.rotation.y = -Math.PI * 0.5 + (p === 0 ? 0.14 : -0.14);
      proceduralExteriorGroup.add(podGroup);

      const base = new THREE.Mesh(podBaseGeo, darkTitaniumMat);
      base.position.y = 0.08;
      base.castShadow = false;
      podGroup.add(base);

      const floorGlow = new THREE.Mesh(podGlowCircleGeo, cyanNeonMat);
      floorGlow.position.y = 0.184;
      floorGlow.castShadow = false;
      podGroup.add(floorGlow);

      const shell = new THREE.Mesh(podShellArcGeo, pearlPanelMat);
      shell.position.y = 1.28;
      shell.castShadow = false;
      podGroup.add(shell);

      const seat = new THREE.Mesh(podSeatGeo, darkTitaniumMat);
      seat.position.set(0, 0.48, 0.08);
      seat.castShadow = false;
      podGroup.add(seat);

      const backrest = new THREE.Mesh(podBackrestGeo, pearlPanelMat);
      backrest.position.set(0, 1.02, -0.22);
      backrest.rotation.x = -0.24;
      backrest.castShadow = false;
      podGroup.add(backrest);

      const ringOuter = new THREE.Mesh(podRingOuterGeo, holoRingCyanMat);
      ringOuter.position.y = 1.44;
      ringOuter.rotation.set(0.45, 0, 0.25);
      ringOuter.castShadow = false;
      podGroup.add(ringOuter);
      podOuterRings.push(ringOuter);

      const ringInner = new THREE.Mesh(podRingInnerGeo, holoRingBlueMat);
      ringInner.position.y = 1.44;
      ringInner.rotation.set(-0.55, 0.4, -0.2);
      ringInner.castShadow = false;
      podGroup.add(ringInner);
      podInnerRings.push(ringInner);
    }
  }

  addStaticMesh(
    proceduralExteriorGroup,
    mergeSimpleGeometries(pavWhiteParts, true),
    pearlPanelMat,
    'VrDivePavilionRoofs',
    true,
  );
  addStaticMesh(
    proceduralExteriorGroup,
    mergeSimpleGeometries(pavDarkParts, true),
    darkTitaniumMat,
    'VrDivePavilionFrames',
  );
  addStaticMesh(
    proceduralExteriorGroup,
    mergeSimpleGeometries(pavGlassParts, true),
    pavilionGlassMat,
    'VrDivePavilionGlass',
  );
  addStaticMesh(
    proceduralExteriorGroup,
    mergeSimpleGeometries(pavNeonParts, true),
    cyanNeonMat,
    'VrDivePavilionNeon',
  );

  // --- (vi) 受付カウンター（幅 5.4m 三日月デザイン）＆ VR 受付コンシェルジュ・アンドロイド ---
  const counterWorldX = 92.35;
  const counterWorldZ = VR_ARENA_PLACEMENT.reception.staffZ;
  const counterGroup = new THREE.Group();
  counterGroup.name = 'VrArenaReceptionCounter';
  counterGroup.position.set(counterWorldX, topY, counterWorldZ);
  group.add(counterGroup);

  const counterBodyGeo = createCurvedCounterGeometry(0.8, 5.4, 0.92);
  counterBodyGeo.translate(0, 0.035, 0);
  addStaticMesh(counterGroup, counterBodyGeo, pearlPanelMat, 'VrReceptionDeskBody', true);

  const counterTopGeo = createCurvedCounterGeometry(0.9, 5.56, 0.05);
  counterTopGeo.translate(0, 1.01, 0);
  addStaticMesh(counterGroup, counterTopGeo, counterTopMat, 'VrReceptionDeskTop', false);

  const counterLedParts: THREE.BufferGeometry[] = [];
  const baseGlowStrip = new THREE.BoxGeometry(0.05, 0.05, 5.05);
  baseGlowStrip.translate(-0.44, 0.06, 0);
  counterLedParts.push(baseGlowStrip);
  const topGlowStrip = new THREE.BoxGeometry(0.05, 0.04, 5.3);
  topGlowStrip.translate(-0.47, 0.93, 0);
  counterLedParts.push(topGlowStrip);
  addStaticMesh(
    counterGroup,
    mergeSimpleGeometries(counterLedParts, true),
    cyanNeonMat,
    'VrReceptionDeskGlow',
  );

  // カウンター両端の低角度ミニホロコンソール（中央視界＆アンドロイドの顔を塞がない配置）
  for (const [idx, cz] of [
    [0, -1.95],
    [1, 1.95],
  ] as const) {
    const miniPad = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.68, 0.36)), holoMonitorMat);
    miniPad.name = `VrReceptionDeskPad_${idx}`;
    miniPad.position.set(-0.08, 1.18, cz);
    miniPad.rotation.set(0, -Math.PI * 0.5, 0);
    miniPad.rotation.order = 'YXZ';
    miniPad.rotation.x = -0.35;
    miniPad.castShadow = false;
    counterGroup.add(miniPad);
  }

  // 受付カウンター OBB コライダー（プレイヤー X=91.2 とカウンター内側 X=93.2 の間）
  registerBoxCollider(
    'vr_arena_reception_counter',
    counterWorldX,
    counterWorldZ,
    0.86,
    5.55,
    topY,
    topY + 1.55,
    0,
  );

  // VR 受付コンシェルジュ・アンドロイド（カウンター内側 Z=40.78：既存スタッフ X=93.3, Z=42.0 と非重複＆即時常駐）
  const conciergeAndroid: VrConciergeAndroidHandle = createVrConciergeAndroid(group, vrTex, {
    worldX: 93.18,
    worldY: topY,
    worldZ: 40.78,
    baseYaw: -Math.PI * 0.5 + 0.14,
    greetRadiusM: 7.0,
  });

  // =========================================================================
  // 1-D. 屋上スペクタクル演出（15m守護神機 × 中央透過ホロロゴ × 右翼カッチョ立体ホロ × 周回戦闘機）
  //      ＆ 新スタジアム GLB（zf_arena_building_hq.glb）非同期差し替え管理
  // =========================================================================
  const mountLocal = VR_ARENA_PLACEMENT.roofMechMountLocal;
  const logoProj = VR_ARENA_PLACEMENT.roofLogoPedestalLocal;
  const kacchoProj = VR_ARENA_PLACEMENT.roofKacchoPedestalLocal;

  // --- (1) 左側最大台座: 15.0m 守護神機（GLB 左側プロジェクター台座天面 y=13.92m 厳密接地） ---
  // フォールバック専用プロシージャル台座（新スタジアム GLB ロード完了時は GLB 側台座のみ表示し重複・Z-fighting 回避）
  const roofPedestalGroup = new THREE.Group();
  roofPedestalGroup.name = 'VrRoofHologramProjector';
  roofPedestalGroup.position.set(mountLocal.x, mountLocal.y - 0.56, mountLocal.z);
  proceduralExteriorGroup.add(roofPedestalGroup);

  const pedParts: THREE.BufferGeometry[] = [];
  const pedLower = new THREE.CylinderGeometry(5.1, 5.7, 0.34, 24);
  scaleGeometryUvs(pedLower, 4.0, 0.5);
  pedLower.translate(0, 0.17, 0);
  pedParts.push(pedLower);
  const pedUpper = new THREE.CylinderGeometry(4.15, 4.6, 0.24, 24);
  scaleGeometryUvs(pedUpper, 3.2, 0.4);
  pedUpper.translate(0, 0.44, 0);
  pedParts.push(pedUpper);
  // 放射状プロジェクターフィン 8 本
  for (let f = 0; f < 8; f += 1) {
    const a = (f / 8) * Math.PI * 2;
    const fin = new THREE.BoxGeometry(0.28, 0.32, 1.25);
    fin.rotateY(a);
    fin.translate(Math.sin(a) * 4.85, 0.34, Math.cos(a) * 4.85);
    pedParts.push(fin);
  }
  addStaticMesh(
    roofPedestalGroup,
    mergeSimpleGeometries(pedParts, true),
    darkTitaniumMat,
    'VrRoofProjectorBase',
  );

  // 台座天面 Y=0.56 から +2.2cm 分離したシアン発光リング＆投影ディスク（フォールバック用）
  const emitterRing = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(4.1, 0.095, 10, 48)),
    cyanNeonMat,
  );
  emitterRing.rotation.x = Math.PI * 0.5;
  emitterRing.position.y = 0.582;
  emitterRing.castShadow = false;
  roofPedestalGroup.add(emitterRing);

  const emitterOuterRing = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(5.25, 0.075, 8, 48)),
    iceBlueNeonMat,
  );
  emitterOuterRing.rotation.x = Math.PI * 0.5;
  emitterOuterRing.position.y = 0.365;
  emitterOuterRing.castShadow = false;
  roofPedestalGroup.add(emitterOuterRing);

  const emitterDisk = new THREE.Mesh(
    trackGeo(new THREE.CircleGeometry(3.92, 36)),
    holoRingCyanMat,
  );
  emitterDisk.rotation.x = -Math.PI * 0.5;
  emitterDisk.position.y = 0.584;
  emitterDisk.castShadow = false;
  roofPedestalGroup.add(emitterDisk);

  // 守護神機足元〜腰回りの多重回転エネルギーリング（新 GLB 台座上でも常時稼働）
  const roofHaloGroup = new THREE.Group();
  roofHaloGroup.name = 'VrRoofEnergyHalos';
  roofHaloGroup.position.set(mountLocal.x, mountLocal.y + 3.6, mountLocal.z);
  arenaGroup.add(roofHaloGroup);

  const outerEnergyRing = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(5.2, 0.11, 10, 52)),
    holoRingBlueMat,
  );
  outerEnergyRing.rotation.set(0.32, 0, 0.24);
  outerEnergyRing.castShadow = false;
  roofHaloGroup.add(outerEnergyRing);

  const midLogoRing = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(4.1, 0.095, 10, 44)),
    holoRingCyanMat,
  );
  midLogoRing.rotation.set(-0.42, 0.3, -0.18);
  midLogoRing.castShadow = false;
  roofHaloGroup.add(midLogoRing);

  const innerOrbitRing = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(3.0, 0.075, 8, 36)),
    cyanNeonMat,
  );
  innerOrbitRing.rotation.set(Math.PI * 0.5 - 0.16, 0, 0);
  innerOrbitRing.castShadow = false;
  roofHaloGroup.add(innerOrbitRing);

  const holoBeamCone = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(3.5, 1.45, 8.6, 24, 1, true)),
    holoBeamMat,
  );
  holoBeamCone.position.set(mountLocal.x, mountLocal.y + 4.3, mountLocal.z);
  holoBeamCone.castShadow = false;
  arenaGroup.add(holoBeamCone);

  // 専用マウント `roofMechMount`（GLB 左側プロジェクター台座天面 y=13.92m へ min.y = 0 で厳密接地）
  const ROOF_PEDESTAL_TOP_Y = mountLocal.y;
  // アリーナ正面・広場・受付側（-X 向き）を見下ろすための Y 回転（モデル正面 +Z → -X）
  const ROOF_MECH_FACING_YAW = -Math.PI * 0.5;
  const roofMechMount = new THREE.Group();
  roofMechMount.name = 'vrRoofMechMount';
  roofMechMount.position.set(mountLocal.x, ROOF_PEDESTAL_TOP_Y, mountLocal.z);
  arenaGroup.add(roofMechMount);

  // 未配置／ロード中フォールバック: サイバーコア＋回転エネルギーウィングホログラム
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

  // --- (2) 屋上中央台座: 透過空間ホログラム文字ロゴ「ZERO / FRONTIER」（紺プレート撤去＋淡い光柱＋2段ホロ文字） ---
  const logoProjX = logoProj.x;
  const logoProjY = logoProj.y;
  const logoProjZ = logoProj.z;

  // フォールバック専用の中央台座ベース（GLB ロード後は GLB 側中央台座リングを使用）
  const roofLogoProjBase = new THREE.Mesh(
    trackGeo(scaleGeometryUvs(new THREE.CylinderGeometry(2.15, 2.45, 0.3, 20), 2.5, 0.4)),
    darkTitaniumMat,
  );
  roofLogoProjBase.name = 'VrRoofCenterHoloProjectorBase';
  roofLogoProjBase.position.set(logoProjX, logoProjY - 0.15, logoProjZ);
  roofLogoProjBase.castShadow = false;
  proceduralExteriorGroup.add(roofLogoProjBase);

  const roofLogoProjRing = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(2.05, 0.07, 8, 36)),
    cyanNeonMat,
  );
  roofLogoProjRing.rotation.x = Math.PI * 0.5;
  roofLogoProjRing.position.set(logoProjX, logoProjY + 0.02, logoProjZ);
  roofLogoProjRing.castShadow = false;
  proceduralExteriorGroup.add(roofLogoProjRing);

  const roofLogoBeam = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(2.45, 1.35, 6.8, 20, 1, true)),
    holoBeamMat,
  );
  roofLogoBeam.name = 'VrRoofCenterHoloBeam';
  roofLogoBeam.position.set(logoProjX, logoProjY + 3.4, logoProjZ);
  roofLogoBeam.castShadow = false;
  arenaGroup.add(roofLogoBeam);

  const roofHoloLogoGroup = new THREE.Group();
  roofHoloLogoGroup.name = 'VrRoofFloatingHoloLogo';
  const roofHoloLogoBaseY = logoProjY + 5.75;
  roofHoloLogoGroup.position.set(logoProjX, roofHoloLogoBaseY, logoProjZ);
  roofHoloLogoGroup.rotation.y = -Math.PI * 0.5;
  arenaGroup.add(roofHoloLogoGroup);

  // 2段組「ZERO / FRONTIER」透過ホロ文字（6.6m × 3.3m：ワイド化台座間隔 7.4m/7.6m に合わせて堂々配置、左右と非干渉）
  const roofLogoPlaneGeo = trackGeo(new THREE.PlaneGeometry(6.6, 3.3));
  const roofLogoFront = new THREE.Mesh(roofLogoPlaneGeo, rooftopHoloLogoMat);
  roofLogoFront.position.z = 0;
  roofLogoFront.renderOrder = 3;
  roofLogoFront.castShadow = false;
  roofHoloLogoGroup.add(roofLogoFront);

  const roofLogoScanRing = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(2.8, 0.042, 6, 44)),
    holoRingCyanMat,
  );
  roofLogoScanRing.rotation.x = Math.PI * 0.5;
  roofLogoScanRing.position.y = -1.82;
  roofLogoScanRing.scale.set(1.0, 0.35, 1.0);
  roofLogoScanRing.castShadow = false;
  roofHoloLogoGroup.add(roofLogoScanRing);

  // --- (3) 屋上右側台座: 大型カッチョ立体ホログラム（GLB 右側台座へ精密合体・昼空高コントラスト維持） ---
  const kacchoProjX = kacchoProj.x;
  const kacchoProjY = kacchoProj.y;
  const kacchoProjZ = kacchoProj.z;

  // フォールバック専用の右側台座ベース（GLB ロード後は GLB 側右側台座リングを使用）
  const kacchoPedBase = new THREE.Mesh(
    trackGeo(scaleGeometryUvs(new THREE.CylinderGeometry(2.15, 2.45, 0.32, 22), 2.8, 0.4)),
    darkTitaniumMat,
  );
  kacchoPedBase.name = 'VrRoofKacchoProjectorBase';
  kacchoPedBase.position.set(kacchoProjX, kacchoProjY - 0.16, kacchoProjZ);
  kacchoPedBase.castShadow = false;
  proceduralExteriorGroup.add(kacchoPedBase);

  const kacchoPedRing = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(2.05, 0.075, 8, 40)),
    cyanNeonMat,
  );
  kacchoPedRing.rotation.x = Math.PI * 0.5;
  kacchoPedRing.position.set(kacchoProjX, kacchoProjY + 0.02, kacchoProjZ);
  kacchoPedRing.castShadow = false;
  proceduralExteriorGroup.add(kacchoPedRing);

  const kacchoBeam = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(2.4, 1.3, 6.2, 20, 1, true)),
    holoBeamMat,
  );
  kacchoBeam.name = 'VrRoofKacchoHoloBeam';
  kacchoBeam.position.set(kacchoProjX, kacchoProjY + 3.1, kacchoProjZ);
  kacchoBeam.castShadow = false;
  arenaGroup.add(kacchoBeam);

  const kacchoHoloRoot = new THREE.Group();
  kacchoHoloRoot.name = 'VrRoofKacchoHoloStatue';
  const kacchoHoloBaseY = kacchoProjY + 6.1;
  kacchoHoloRoot.position.set(kacchoProjX, kacchoHoloBaseY, kacchoProjZ);
  // 正面 -X かつ広場中央へ優しく向けた角度
  const kacchoBaseYaw = -Math.PI * 0.5 - 0.18;
  kacchoHoloRoot.rotation.y = kacchoBaseYaw;
  arenaGroup.add(kacchoHoloRoot);

  // カッチョ丸型ボディ（半径 ~1.8m の愛らしい大型ホログラム）
  const kBodyGeo = trackGeo(new THREE.SphereGeometry(1.78, 24, 18));
  const kBodyMesh = new THREE.Mesh(kBodyGeo, kacchoHoloShellMat);
  kBodyMesh.scale.set(1.0, 1.04, 0.98);
  kBodyMesh.renderOrder = 1;
  kBodyMesh.castShadow = false;
  kacchoHoloRoot.add(kBodyMesh);

  const kWireGeo = trackGeo(new THREE.IcosahedronGeometry(1.88, 1));
  const kWireMesh = new THREE.Mesh(kWireGeo, kacchoHoloWireMat);
  kWireMesh.renderOrder = 2;
  kWireMesh.castShadow = false;
  kacchoHoloRoot.add(kWireMesh);

  // カッチョのトップフード輪郭シェル
  const kHoodGeo = trackGeo(
    new THREE.SphereGeometry(1.84, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.38),
  );
  const kHoodMesh = new THREE.Mesh(kHoodGeo, kacchoHoloAccentMat);
  kHoodMesh.scale.set(1.0, 1.04, 0.99);
  kHoodMesh.rotation.x = -0.14;
  kHoodMesh.renderOrder = 2;
  kHoodMesh.castShadow = false;
  kacchoHoloRoot.add(kHoodMesh);

  // 曲面笑顔バイザー（+Z 前面：濃紺バイザー＋発光アイがボディより手前で鮮明描画）
  const kVisorGeo = trackGeo(
    createKacchoHoloVisorPatchGeometry(1.85, 1.91, 1.84, 0.78, -0.4, 0.36, 18, 10),
  );
  const kVisorMesh = new THREE.Mesh(kVisorGeo, kacchoHoloFaceMat);
  kVisorMesh.renderOrder = 3;
  kVisorMesh.castShadow = false;
  kacchoHoloRoot.add(kVisorMesh);

  // 左右うさ耳センサーアンテナ（揺れるピボット付き）
  const kEarStalkGeo = trackGeo(new THREE.CylinderGeometry(0.12, 0.18, 1.02, 10));
  const kEarTipGeo = trackGeo(new THREE.SphereGeometry(0.21, 10, 8));
  const kacchoEarPivots: THREE.Group[] = [];
  for (const side of [-1, 1] as const) {
    const earPivot = new THREE.Group();
    earPivot.position.set(side * 0.72, 1.66, 0.08);
    earPivot.rotation.z = -side * 0.24;
    const stalk = new THREE.Mesh(kEarStalkGeo, kacchoHoloAccentMat);
    stalk.position.y = 0.52;
    stalk.castShadow = false;
    earPivot.add(stalk);
    const tip = new THREE.Mesh(kEarTipGeo, holoRingCyanMat);
    tip.position.y = 1.08;
    tip.castShadow = false;
    earPivot.add(tip);
    kacchoHoloRoot.add(earPivot);
    kacchoEarPivots.push(earPivot);
  }

  // 左右丸型スラスターアーム＆耳横キャップリング
  const kArmGeo = trackGeo(new THREE.CapsuleGeometry(0.29, 0.48, 6, 10));
  const kSideRingGeo = trackGeo(new THREE.TorusGeometry(0.62, 0.065, 8, 20));
  for (const side of [-1, 1] as const) {
    const arm = new THREE.Mesh(kArmGeo, kacchoHoloAccentMat);
    arm.position.set(side * 1.98, -0.32, 0.06);
    arm.rotation.z = side * 0.22;
    arm.castShadow = false;
    kacchoHoloRoot.add(arm);

    const sideRing = new THREE.Mesh(kSideRingGeo, holoRingCyanMat);
    sideRing.position.set(side * 1.76, 0.24, -0.05);
    sideRing.rotation.y = Math.PI * 0.5;
    sideRing.castShadow = false;
    kacchoHoloRoot.add(sideRing);
  }

  // 足元の反重力ツインホロリング
  const kacchoAntiGravOuter = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(2.15, 0.07, 8, 36)),
    holoRingCyanMat,
  );
  kacchoAntiGravOuter.rotation.x = Math.PI * 0.5;
  kacchoAntiGravOuter.position.y = -2.25;
  kacchoAntiGravOuter.castShadow = false;
  kacchoHoloRoot.add(kacchoAntiGravOuter);

  const kacchoAntiGravInner = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(1.38, 0.055, 8, 30)),
    holoRingBlueMat,
  );
  kacchoAntiGravInner.rotation.x = Math.PI * 0.5;
  kacchoAntiGravInner.position.y = -2.52;
  kacchoAntiGravInner.castShadow = false;
  kacchoHoloRoot.add(kacchoAntiGravInner);

  // --- (4) 上空周回ホログラム戦闘機／ドローン 3 機（InstancedMesh 1 DC・ゼロアロケーション） ---
  const fighterOrbits: readonly HoloFighterOrbitSpec[] = [
    {
      centerX: logoProjX + 0.5,
      centerY: logoProjY + 13.8,
      centerZ: logoProjZ,
      radiusX: 12.5,
      radiusZ: 18.0,
      bobAmp: 1.15,
      angularSpeed: 0.42,
      phase: 0.0,
      scale: 1.05,
    },
    {
      centerX: logoProjX,
      centerY: logoProjY + 15.6,
      centerZ: logoProjZ + 0.8,
      radiusX: 14.2,
      radiusZ: 19.8,
      bobAmp: 1.35,
      angularSpeed: 0.36,
      phase: (Math.PI * 2) / 3,
      scale: 0.92,
    },
    {
      centerX: logoProjX + 1.0,
      centerY: logoProjY + 12.2,
      centerZ: logoProjZ - 0.6,
      radiusX: 10.8,
      radiusZ: 15.8,
      bobAmp: 0.9,
      angularSpeed: -0.48,
      phase: (Math.PI * 4) / 3,
      scale: 0.88,
    },
  ];
  const holoFighterGeo = trackGeo(createHoloFighterGeometry());
  const holoFighterInst = new THREE.InstancedMesh(
    holoFighterGeo,
    holoFighterMat,
    fighterOrbits.length,
  );
  holoFighterInst.name = 'VrRoofOrbitingHoloFighters';
  holoFighterInst.castShadow = false;
  holoFighterInst.receiveShadow = false;
  holoFighterInst.frustumCulled = false;
  arenaGroup.add(holoFighterInst);

  // --- 新スタジアム GLB（zf_arena_building_hq.glb）＆ 屋上15m守護神機 GLB の非同期差し替え管理 ---
  const ARENA_BUILDING_FACING_YAW = -Math.PI * 0.5;
  const ARENA_BUILDING_LOCAL_OFFSET_X = -1.65;
  const ARENA_BUILDING_LOCAL_OFFSET_Z = -1.75;

  let loadedArenaBuildingInstance: VrClonedModelInstance | null = null;
  let loadedMechInstance: VrClonedModelInstance | null = null;
  let loadedMechGlbRoot: THREE.Object3D | null = null;
  let glbLoadToken = 0;
  let buildingLoadToken = 0;
  let isDisposed = false;
  let latestNightFactorForGlb = 0;

  const configureArenaBuildingMaterials = (instance: VrClonedModelInstance): void => {
    instance.root.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (let i = 0; i < mats.length; i += 1) {
        const m = mats[i];
        if (!m) continue;
        if (m.name === 'ZF_CurvedGlass' || m.name === 'ZF_PavilionGlass') {
          // 透過ガラスを renderOrder=1 とし、前面の透過発光文字ロゴ (renderOrder=3) が確実に手前描画されるようにする
          mesh.renderOrder = 1;
        }
      }
    });

    const records = instance.materials;
    for (let i = 0; i < records.length; i += 1) {
      const rec = records[i];
      const std = rec.material;
      const phys = std as THREE.MeshPhysicalMaterial;
      if (typeof phys.transmission === 'number' && phys.transmission > 0) {
        phys.transmission = 0;
        phys.needsUpdate = true;
      }

      if (
        rec.name === 'ZF_WhiteShell' ||
        rec.name === 'ZF_ShellTrim' ||
        rec.name === 'ZF_DarkFrame' ||
        rec.name === 'ZF_RoofDeck'
      ) {
        // 白シェル・トリム・フレーム・屋上床は夜間にベタ光りさせず、建築本来の立体陰影を活かす
        std.emissive.setHex(0x000000);
        std.emissiveIntensity = 0;
      } else if (rec.name === 'ZF_CurvedGlass') {
        std.transparent = true;
        std.depthWrite = false;
        std.opacity = 0.34;
        std.needsUpdate = true;
      } else if (rec.name === 'ZF_PavilionGlass') {
        std.transparent = true;
        std.depthWrite = false;
        std.opacity = 0.24;
        std.needsUpdate = true;
      }
    }
  };

  const applyArenaBuildingLighting = (factor: number): void => {
    latestNightFactorForGlb = clamp01(factor);
    if (!loadedArenaBuildingInstance) return;
    const nf = latestNightFactorForGlb;
    const records = loadedArenaBuildingInstance.materials;
    for (let i = 0; i < records.length; i += 1) {
      const rec = records[i];
      const std = rec.material;
      switch (rec.name) {
        case 'ZF_WhiteShell':
          std.emissiveIntensity = 0;
          std.envMapIntensity = 0.92 - nf * 0.24;
          break;
        case 'ZF_ShellTrim':
          std.emissiveIntensity = 0;
          std.envMapIntensity = 0.95 - nf * 0.24;
          break;
        case 'ZF_DarkFrame':
          std.emissiveIntensity = 0;
          std.envMapIntensity = 0.9 - nf * 0.2;
          break;
        case 'ZF_RoofDeck':
          std.emissiveIntensity = 0;
          std.envMapIntensity = 0.86 - nf * 0.2;
          break;
        case 'ZF_CurvedGlass':
          std.opacity = 0.34 - nf * 0.04;
          std.envMapIntensity = 1.16 - nf * 0.18;
          break;
        case 'ZF_PavilionGlass':
          std.opacity = 0.24 - nf * 0.03;
          std.envMapIntensity = 1.1 - nf * 0.16;
          break;
        case 'ZF_CyanNeon':
          std.emissive.copy(rec.baseEmissive);
          std.emissiveIntensity = rec.baseEmissiveIntensity * (0.58 + nf * 0.62);
          break;
        case 'ZF_PurpleNeon':
          std.emissive.copy(rec.baseEmissive);
          std.emissiveIntensity = rec.baseEmissiveIntensity * (0.52 + nf * 0.72);
          break;
        case 'ZF_WarmAtrium':
          std.emissive.copy(rec.baseEmissive);
          std.emissiveIntensity = rec.baseEmissiveIntensity * (0.56 + nf * 0.66);
          break;
        case 'ZF_AtriumWall':
          std.emissive.copy(rec.baseEmissive);
          std.emissiveIntensity = rec.baseEmissiveIntensity * (0.65 + nf * 0.85);
          break;
        case 'ZF_DarkAtrium':
          std.emissive.copy(rec.baseEmissive);
          std.emissiveIntensity = rec.baseEmissiveIntensity * (0.6 + nf * 0.9);
          break;
        default:
          break;
      }
    }
  };

  const clearLoadedArenaBuilding = (): void => {
    if (loadedArenaBuildingInstance) {
      loadedArenaBuildingInstance.dispose();
      loadedArenaBuildingInstance = null;
    }
  };

  const loadArenaBuildingGlb = async (): Promise<boolean> => {
    if (isDisposed) return false;
    const token = ++buildingLoadToken;
    const instance = await createVrArenaBuildingModel();
    if (!instance) return false;
    if (isDisposed || token !== buildingLoadToken) {
      instance.dispose();
      if (isDisposed) {
        disposeVrAssetModelEntry('arena_building');
      }
      return false;
    }

    clearLoadedArenaBuilding();
    instance.root.name = 'VrLoadedArenaBuildingGlb';
    // min.y = 0 で竹芝拡張デッキ天面 (arenaGroup Y=0) へ厳密接地、正面 -X 向き (-Math.PI * 0.5)
    instance.root.position.set(
      ARENA_BUILDING_LOCAL_OFFSET_X,
      0,
      ARENA_BUILDING_LOCAL_OFFSET_Z,
    );
    instance.root.rotation.set(0, ARENA_BUILDING_FACING_YAW, 0);
    configureArenaBuildingMaterials(instance);
    arenaGroup.add(instance.root);
    loadedArenaBuildingInstance = instance;

    // 新スタジアム GLB が完了したら旧プロシージャル外殻・旧パビリオン・旧台座ベースを非表示へ切替
    proceduralExteriorGroup.visible = false;
    applyArenaBuildingLighting(latestNightFactorForGlb);
    return true;
  };

  const applyHeroMechLighting = (factor: number): void => {
    latestNightFactorForGlb = clamp01(factor);
    if (!loadedMechInstance) return;
    const mats = loadedMechInstance.materials;
    for (let i = 0; i < mats.length; i += 1) {
      const rec = mats[i];
      rec.material.emissive.copy(rec.baseEmissive);
      rec.material.emissiveIntensity =
        rec.baseEmissiveIntensity * (0.95 + latestNightFactorForGlb * 0.55);
      rec.material.envMapIntensity =
        Math.max(rec.baseEnvMapIntensity, 1.15) - latestNightFactorForGlb * 0.08;
    }
  };

  const applyHeroMechFraming = (): void => {
    roofHaloGroup.position.set(mountLocal.x, ROOF_PEDESTAL_TOP_Y + 1.15, mountLocal.z);
    roofHaloGroup.scale.setScalar(1.26);
    holoBeamCone.scale.set(1.22, 1.0, 1.22);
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
    applyHeroMechLighting(latestNightFactorForGlb);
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

  // 新スタジアム GLB と屋上 15m 守護神機 GLB を並列非同期ロード（失敗時は既存プロシージャルへ無停止フォールバック）
  void loadArenaBuildingGlb();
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
    const bucket = i % 3;
    const ratio = i / PARTICLE_COUNT;
    const baseX = bucket === 0 ? mountLocal.x : bucket === 1 ? logoProjX : kacchoProjX;
    const baseZ = bucket === 0 ? mountLocal.z : bucket === 1 ? logoProjZ : kacchoProjZ;
    particleSeeds.push({
      baseX,
      baseY: mountLocal.y + 0.08,
      baseZ,
      orbitRadius: 2.0 + (i % 4) * 0.85,
      riseHeight: bucket === 0 ? 11.5 : 8.4,
      speed: 0.15 + (i % 5) * 0.04,
      phase: ratio * Math.PI * 2,
      scale: 0.8 + (i % 3) * 0.32,
    });
  }

  // =========================================================================
  // 1-F. テーマパーク近未来オブジェ群（発光ボラード・サイバーイルミ街路樹・エネルギーパイロン・ミニホロ展示スタンド・案内キオスク）
  // =========================================================================
  const bollardCoords: ReadonlyArray<readonly [number, number]> = [
    [74.8, 44.4],
    [74.8, 58.8],
    [80.1, 17.2],
    [86.7, 17.2],
    [94.2, 17.2],
    [80.5, 63.2],
    [87.0, 63.2],
    [94.2, 63.2],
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

  // --- (1) サイバー・イルミネーション街路樹（洗練デザイン・8基、InstancedMesh 4 DC） ---
  // 旧「青い丸玉の木」を完全廃止し、スリムなダークシルバー幹＋放射状ブランチ骨格＋
  // 白×アイスブルー×シアンの繊細なイルミ光リング＆ファセット・クリスタルリーフ群へ刷新。
  const cyberTreeCoords: ReadonlyArray<readonly [number, number, number]> = [
    [76.8, 17.0, 1.02],
    [83.4, 17.0, 1.08],
    [90.0, 17.0, 0.98],
    [118.6, 17.4, 1.06],
    [77.2, 63.4, 1.0],
    [83.8, 63.4, 1.06],
    [90.2, 63.4, 0.96],
    [118.6, 63.0, 1.04],
  ];

  const cyberTreeFrameParts: THREE.BufferGeometry[] = [];
  const cyberTreeCrystalParts: THREE.BufferGeometry[] = [];
  const cyberTreeCyanRingParts: THREE.BufferGeometry[] = [];
  const cyberTreeWarmNodeParts: THREE.BufferGeometry[] = [];

  // ステップ付き八角メタリック台座＆スリムテーパー幹
  const treePlinthBot = new THREE.CylinderGeometry(0.58, 0.68, 0.16, 8);
  treePlinthBot.translate(0, 0.08, 0);
  cyberTreeFrameParts.push(treePlinthBot);
  const treePlinthTop = new THREE.CylinderGeometry(0.46, 0.56, 0.12, 8);
  treePlinthTop.translate(0, 0.22, 0);
  cyberTreeFrameParts.push(treePlinthTop);
  const slimTrunk = new THREE.CylinderGeometry(0.068, 0.118, 2.58, 10);
  slimTrunk.translate(0, 1.54, 0);
  cyberTreeFrameParts.push(slimTrunk);

  // 放射状ブランチ 6 本（上向きに優雅に広がる骨格＋先端クリスタルリーフ＋ウォームホワイト光珠）
  const branchCount = 6;
  for (let b = 0; b < branchCount; b += 1) {
    const yaw = (b / branchCount) * Math.PI * 2;
    const isHigh = b % 2 === 0;
    const branchLen = isHigh ? 1.52 : 1.28;
    const tiltRad = isHigh ? 0.58 : 0.78;
    const baseH = isHigh ? 2.48 : 2.26;
    const dirX = Math.sin(yaw) * Math.sin(tiltRad);
    const dirY = Math.cos(tiltRad);
    const dirZ = Math.cos(yaw) * Math.sin(tiltRad);

    const branchCyl = new THREE.CylinderGeometry(0.02, 0.044, branchLen, 6);
    branchCyl.translate(0, branchLen * 0.5, 0);
    branchCyl.rotateX(tiltRad);
    branchCyl.rotateY(yaw);
    branchCyl.translate(0, baseH, 0);
    cyberTreeFrameParts.push(branchCyl);

    // 枝の中間〜先端に繊細なファセット・クリスタルリーフを 2 房配置
    for (const frac of [0.58, 0.94] as const) {
      const cx = dirX * branchLen * frac;
      const cy = baseH + dirY * branchLen * frac;
      const cz = dirZ * branchLen * frac;
      const leaf = new THREE.OctahedronGeometry(frac > 0.8 ? 0.19 : 0.15, 0);
      leaf.scale(0.65, 1.45, 0.65);
      leaf.rotateX(tiltRad * 0.65);
      leaf.rotateY(yaw);
      leaf.translate(cx, cy, cz);
      cyberTreeCrystalParts.push(leaf);
    }

    // 枝先にウォームホワイトのイルミネーション光粒
    const tipNode = new THREE.OctahedronGeometry(0.065, 0);
    tipNode.translate(
      dirX * (branchLen + 0.06),
      baseH + dirY * (branchLen + 0.06),
      dirZ * (branchLen + 0.06),
    );
    cyberTreeWarmNodeParts.push(tipNode);
  }

  // 上部クラウンスパイア 3 本（繊細な垂直〜微傾クリスタル尖塔）
  for (let s = 0; s < 3; s += 1) {
    const yaw = (s / 3) * Math.PI * 2 + 0.45;
    const spireLen = 1.42;
    const spireTilt = 0.22;
    const spire = new THREE.CylinderGeometry(0.016, 0.032, spireLen, 6);
    spire.translate(0, spireLen * 0.5, 0);
    spire.rotateX(spireTilt);
    spire.rotateY(yaw);
    spire.translate(0, 2.68, 0);
    cyberTreeFrameParts.push(spire);

    const sx = Math.sin(yaw) * Math.sin(spireTilt) * spireLen;
    const sy = 2.68 + Math.cos(spireTilt) * spireLen;
    const sz = Math.cos(yaw) * Math.sin(spireTilt) * spireLen;

    const topCrystal = new THREE.OctahedronGeometry(0.17, 0);
    topCrystal.scale(0.58, 1.65, 0.58);
    topCrystal.translate(sx, sy - 0.08, sz);
    cyberTreeCrystalParts.push(topCrystal);

    const spireLight = new THREE.OctahedronGeometry(0.06, 0);
    spireLight.translate(sx, sy + 0.12, sz);
    cyberTreeWarmNodeParts.push(spireLight);
  }

  // 台座エッジ＆枝冠を巡る繊細なシアン／アイスブルー発光リング群
  const treeBaseRing = new THREE.TorusGeometry(0.56, 0.026, 6, 20);
  treeBaseRing.rotateX(Math.PI * 0.5);
  treeBaseRing.translate(0, 0.295, 0);
  cyberTreeCyanRingParts.push(treeBaseRing);

  const treeStemRing = new THREE.TorusGeometry(0.115, 0.02, 6, 16);
  treeStemRing.rotateX(Math.PI * 0.5);
  treeStemRing.translate(0, 1.45, 0);
  cyberTreeCyanRingParts.push(treeStemRing);

  const canopyRingLow = new THREE.TorusGeometry(0.84, 0.022, 6, 26);
  canopyRingLow.rotateX(Math.PI * 0.5 + 0.12);
  canopyRingLow.translate(0, 2.74, 0);
  cyberTreeCyanRingParts.push(canopyRingLow);

  const canopyRingMid = new THREE.TorusGeometry(1.14, 0.024, 6, 28);
  canopyRingMid.rotateX(Math.PI * 0.5 - 0.1);
  canopyRingMid.translate(0, 3.3, 0);
  cyberTreeCyanRingParts.push(canopyRingMid);

  const canopyRingTop = new THREE.TorusGeometry(0.58, 0.02, 6, 22);
  canopyRingTop.rotateX(Math.PI * 0.5 + 0.08);
  canopyRingTop.translate(0, 3.92, 0);
  cyberTreeCyanRingParts.push(canopyRingTop);

  // 台座上の 4 点アップライトアクセント（ウォームホワイト）
  for (let u = 0; u < 4; u += 1) {
    const ua = (u / 4) * Math.PI * 2 + Math.PI * 0.25;
    const uplight = new THREE.CylinderGeometry(0.042, 0.048, 0.04, 6);
    uplight.translate(Math.cos(ua) * 0.34, 0.3, Math.sin(ua) * 0.34);
    cyberTreeWarmNodeParts.push(uplight);
  }

  const cyberTreeFrameGeo = trackGeo(mergeSimpleGeometries(cyberTreeFrameParts, true));
  const cyberTreeCrystalGeo = trackGeo(mergeSimpleGeometries(cyberTreeCrystalParts, true));
  const cyberTreeCyanGeo = trackGeo(mergeSimpleGeometries(cyberTreeCyanRingParts, true));
  const cyberTreeWarmGeo = trackGeo(mergeSimpleGeometries(cyberTreeWarmNodeParts, true));

  const cyberTreeFrameInst = new THREE.InstancedMesh(
    cyberTreeFrameGeo,
    darkSilverMetalMat,
    cyberTreeCoords.length,
  );
  cyberTreeFrameInst.name = 'VrCyberIllumTreeFrames';
  cyberTreeFrameInst.castShadow = false;
  cyberTreeFrameInst.receiveShadow = false;
  cyberTreeFrameInst.frustumCulled = false;

  const cyberTreeCrystalInst = new THREE.InstancedMesh(
    cyberTreeCrystalGeo,
    crystalLeafMat,
    cyberTreeCoords.length,
  );
  cyberTreeCrystalInst.name = 'VrCyberIllumTreeCrystals';
  cyberTreeCrystalInst.castShadow = false;
  cyberTreeCrystalInst.receiveShadow = false;
  cyberTreeCrystalInst.frustumCulled = false;

  const cyberTreeCyanInst = new THREE.InstancedMesh(
    cyberTreeCyanGeo,
    cyanNeonMat,
    cyberTreeCoords.length,
  );
  cyberTreeCyanInst.name = 'VrCyberIllumTreeCyanRings';
  cyberTreeCyanInst.castShadow = false;
  cyberTreeCyanInst.receiveShadow = false;
  cyberTreeCyanInst.frustumCulled = false;

  const cyberTreeWarmInst = new THREE.InstancedMesh(
    cyberTreeWarmGeo,
    warmWhiteIllumMat,
    cyberTreeCoords.length,
  );
  cyberTreeWarmInst.name = 'VrCyberIllumTreeWarmNodes';
  cyberTreeWarmInst.castShadow = false;
  cyberTreeWarmInst.receiveShadow = false;
  cyberTreeWarmInst.frustumCulled = false;

  for (let i = 0; i < cyberTreeCoords.length; i += 1) {
    const [tx, tz, sc] = cyberTreeCoords[i];
    initDummy.position.set(tx, topY, tz);
    initDummy.rotation.set(0, i * 0.92, 0);
    initDummy.scale.setScalar(sc);
    initDummy.updateMatrix();
    cyberTreeFrameInst.setMatrixAt(i, initDummy.matrix);
    cyberTreeCrystalInst.setMatrixAt(i, initDummy.matrix);
    cyberTreeCyanInst.setMatrixAt(i, initDummy.matrix);
    cyberTreeWarmInst.setMatrixAt(i, initDummy.matrix);

    registerBoxCollider(
      `vr_arena_cyber_tree_${i}`,
      tx,
      tz,
      1.08 * sc,
      1.08 * sc,
      topY,
      topY + 3.6,
      0,
    );
  }
  cyberTreeFrameInst.instanceMatrix.needsUpdate = true;
  cyberTreeCrystalInst.instanceMatrix.needsUpdate = true;
  cyberTreeCyanInst.instanceMatrix.needsUpdate = true;
  cyberTreeWarmInst.instanceMatrix.needsUpdate = true;
  group.add(cyberTreeFrameInst, cyberTreeCrystalInst, cyberTreeCyanInst, cyberTreeWarmInst);

  // --- (2) エントランス・エネルギーパイロン（アプローチ誘導ゲート柱・6基、InstancedMesh 5 DC） ---
  // 海側プロムナード開口〜正面受付へ向かうメインストリート両脇を演出（幅 10.6m 以上の中央動線を完全確保）。
  interface EntrancePylonSpec {
    readonly x: number;
    readonly z: number;
    readonly yaw: number;
    readonly flagSide: 1 | -1;
  }
  const entrancePylonSpecs: readonly EntrancePylonSpec[] = [
    // 第1ペア: プロムナード開口ウェルカムゲート両脇
    { x: 76.6, z: 44.0, yaw: -Math.PI * 0.5 + 0.16, flagSide: 1 },
    { x: 76.6, z: 58.6, yaw: -Math.PI * 0.5 - 0.16, flagSide: -1 },
    // 第2ペア: 中央アプローチ通り両脇
    { x: 83.2, z: 34.0, yaw: -Math.PI * 0.5 + 0.08, flagSide: 1 },
    { x: 83.2, z: 51.6, yaw: -Math.PI * 0.5 - 0.08, flagSide: -1 },
    // 第3ペア: アリーナ正面フォーコート両脇
    { x: 89.2, z: 34.6, yaw: -Math.PI * 0.5, flagSide: 1 },
    { x: 89.2, z: 49.4, yaw: -Math.PI * 0.5, flagSide: -1 },
  ];

  const pylonPearlParts: THREE.BufferGeometry[] = [];
  const pylonDarkParts: THREE.BufferGeometry[] = [];
  const pylonCyanParts: THREE.BufferGeometry[] = [];
  const pylonPurpleParts: THREE.BufferGeometry[] = [];

  // 台座＆インナーダークフレーム（高さ 3.85m）
  const pPlinth = scaleGeometryUvs(new THREE.BoxGeometry(0.76, 0.24, 0.72), 0.7, 0.25);
  pPlinth.translate(0, 0.12, 0);
  pylonDarkParts.push(pPlinth);

  const pCoreColumn = scaleGeometryUvs(new THREE.BoxGeometry(0.34, 3.52, 0.42), 0.5, 2.4);
  pCoreColumn.translate(0, 1.98, 0);
  pylonDarkParts.push(pCoreColumn);

  const pCrownCap = scaleGeometryUvs(new THREE.BoxGeometry(0.46, 0.14, 0.54), 0.5, 0.2);
  pCrownCap.translate(0, 3.78, 0);
  pylonDarkParts.push(pCrownCap);

  // 左右パールホワイト近未来ブレード外装フィン（わずかに上細りの洗練プロポーション）
  for (const side of [-1, 1] as const) {
    const finLower = scaleGeometryUvs(new THREE.BoxGeometry(0.14, 2.4, 0.56), 0.3, 1.8);
    finLower.translate(side * 0.24, 1.44, 0);
    pylonPearlParts.push(finLower);

    const finUpper = scaleGeometryUvs(new THREE.BoxGeometry(0.11, 1.24, 0.44), 0.25, 1.0);
    finUpper.rotateZ(-side * 0.06);
    finUpper.translate(side * 0.2, 3.16, 0);
    pylonPearlParts.push(finUpper);
  }

  // 前後面 縦長シアン発光エネルギーライン＋台座シアンアクセント
  const pCyanFront = new THREE.BoxGeometry(0.075, 3.18, 0.04);
  pCyanFront.translate(0, 1.96, 0.23);
  pylonCyanParts.push(pCyanFront);
  const pCyanBack = new THREE.BoxGeometry(0.075, 3.18, 0.04);
  pCyanBack.translate(0, 1.96, -0.23);
  pylonCyanParts.push(pCyanBack);
  const pBaseCyan = new THREE.BoxGeometry(0.8, 0.04, 0.76);
  pBaseCyan.translate(0, 0.245, 0);
  pylonCyanParts.push(pBaseCyan);

  // 側面 縦長パープル間接光スリット（GLB 本体の ZF_PurpleNeon と世界観統一）
  for (const side of [-1, 1] as const) {
    const pPurpleSide = new THREE.BoxGeometry(0.04, 2.62, 0.09);
    pPurpleSide.translate(side * 0.315, 1.88, 0);
    pylonPurpleParts.push(pPurpleSide);
  }
  const pTopPurple = new THREE.BoxGeometry(0.4, 0.055, 0.48);
  pTopPurple.translate(0, 3.88, 0);
  pylonPurpleParts.push(pTopPurple);

  const pylonPearlGeo = trackGeo(mergeSimpleGeometries(pylonPearlParts, true));
  const pylonDarkGeo = trackGeo(mergeSimpleGeometries(pylonDarkParts, true));
  const pylonCyanGeo = trackGeo(mergeSimpleGeometries(pylonCyanParts, true));
  const pylonPurpleGeo = trackGeo(mergeSimpleGeometries(pylonPurpleParts, true));

  // 上部ミニ・ホログラムフラッグ（アーム＋半透明バナー）
  const pylonFlagGeo = trackGeo(new THREE.PlaneGeometry(1.36, 0.68));
  const pylonFlagArmGeo = trackGeo(new THREE.BoxGeometry(1.42, 0.036, 0.04));

  const pylonPearlInst = new THREE.InstancedMesh(pylonPearlGeo, pearlPanelMat, entrancePylonSpecs.length);
  pylonPearlInst.name = 'VrEntrancePylonPearlFins';
  pylonPearlInst.castShadow = false;
  pylonPearlInst.receiveShadow = false;
  pylonPearlInst.frustumCulled = false;

  const pylonDarkInst = new THREE.InstancedMesh(pylonDarkGeo, darkTitaniumMat, entrancePylonSpecs.length);
  pylonDarkInst.name = 'VrEntrancePylonFrames';
  pylonDarkInst.castShadow = false;
  pylonDarkInst.receiveShadow = false;
  pylonDarkInst.frustumCulled = false;

  const pylonCyanInst = new THREE.InstancedMesh(pylonCyanGeo, cyanNeonMat, entrancePylonSpecs.length);
  pylonCyanInst.name = 'VrEntrancePylonCyanSlits';
  pylonCyanInst.castShadow = false;
  pylonCyanInst.receiveShadow = false;
  pylonCyanInst.frustumCulled = false;

  const pylonPurpleInst = new THREE.InstancedMesh(pylonPurpleGeo, purpleNeonMat, entrancePylonSpecs.length);
  pylonPurpleInst.name = 'VrEntrancePylonPurpleSlits';
  pylonPurpleInst.castShadow = false;
  pylonPurpleInst.receiveShadow = false;
  pylonPurpleInst.frustumCulled = false;

  const pylonFlagArmInst = new THREE.InstancedMesh(
    pylonFlagArmGeo,
    darkSilverMetalMat,
    entrancePylonSpecs.length,
  );
  pylonFlagArmInst.name = 'VrEntrancePylonFlagArms';
  pylonFlagArmInst.castShadow = false;
  pylonFlagArmInst.receiveShadow = false;
  pylonFlagArmInst.frustumCulled = false;

  const pylonFlagInst = new THREE.InstancedMesh(
    pylonFlagGeo,
    pylonHoloFlagMat,
    entrancePylonSpecs.length,
  );
  pylonFlagInst.name = 'VrEntrancePylonHoloFlags';
  pylonFlagInst.castShadow = false;
  pylonFlagInst.receiveShadow = false;
  pylonFlagInst.frustumCulled = false;
  pylonFlagInst.renderOrder = 2;

  for (let i = 0; i < entrancePylonSpecs.length; i += 1) {
    const ps = entrancePylonSpecs[i];
    initDummy.position.set(ps.x, topY, ps.z);
    initDummy.rotation.set(0, ps.yaw, 0);
    initDummy.scale.set(1, 1, 1);
    initDummy.updateMatrix();
    pylonPearlInst.setMatrixAt(i, initDummy.matrix);
    pylonDarkInst.setMatrixAt(i, initDummy.matrix);
    pylonCyanInst.setMatrixAt(i, initDummy.matrix);
    pylonPurpleInst.setMatrixAt(i, initDummy.matrix);

    // 上部ミニ・ホログラムフラッグをアプローチ通路内側へ突き出し配置（高さ 2.86〜3.54m で歩行者の頭上クリア）
    const flagOffset = ps.flagSide * 0.88;
    const cosY = Math.cos(ps.yaw);
    const sinY = Math.sin(ps.yaw);
    const fx = ps.x + cosY * flagOffset;
    const fz = ps.z - sinY * flagOffset;

    initDummy.position.set(fx, topY + 3.56, fz);
    initDummy.rotation.set(0, ps.yaw, 0);
    initDummy.scale.set(1, 1, 1);
    initDummy.updateMatrix();
    pylonFlagArmInst.setMatrixAt(i, initDummy.matrix);

    initDummy.position.set(fx, topY + 3.18, fz);
    initDummy.rotation.set(0, ps.yaw, 0);
    initDummy.scale.set(1, 1, 1);
    initDummy.updateMatrix();
    pylonFlagInst.setMatrixAt(i, initDummy.matrix);

    registerBoxCollider(
      `vr_arena_energy_pylon_${i}`,
      ps.x,
      ps.z,
      0.8,
      0.78,
      topY,
      topY + 3.92,
      ps.yaw,
    );
  }
  pylonPearlInst.instanceMatrix.needsUpdate = true;
  pylonDarkInst.instanceMatrix.needsUpdate = true;
  pylonCyanInst.instanceMatrix.needsUpdate = true;
  pylonPurpleInst.instanceMatrix.needsUpdate = true;
  pylonFlagArmInst.instanceMatrix.needsUpdate = true;
  pylonFlagInst.instanceMatrix.needsUpdate = true;
  group.add(
    pylonPearlInst,
    pylonDarkInst,
    pylonCyanInst,
    pylonPurpleInst,
    pylonFlagArmInst,
    pylonFlagInst,
  );

  // --- (3) 広場サイド「VRメカ＆エネルギーコア・ミニホロ展示スタンド」（左右各1基、動線外） ---
  interface PlazaMonumentSpec {
    readonly id: string;
    readonly x: number;
    readonly z: number;
    readonly yaw: number;
    readonly variant: 'battle' | 'ranking';
  }
  const plazaMonumentSpecs: readonly PlazaMonumentSpec[] = [
    {
      id: 'vr_arena_holo_monument_north',
      x: 85.4,
      z: 25.4,
      yaw: -Math.PI * 0.34,
      variant: 'battle',
    },
    {
      id: 'vr_arena_holo_monument_south',
      x: 85.4,
      z: 57.6,
      yaw: -Math.PI * 0.66,
      variant: 'ranking',
    },
  ];

  interface PlazaMonumentRuntime {
    readonly corePivot: THREE.Group;
    readonly baseY: number;
    readonly coreMesh: THREE.Mesh;
    readonly cageMesh: THREE.Mesh;
    readonly outerGyro: THREE.Mesh;
    readonly innerGyro: THREE.Mesh;
    readonly badgeMesh: THREE.Mesh;
    readonly badgeBaseY: number;
    readonly phase: number;
  }
  const plazaMonuments: PlazaMonumentRuntime[] = [];

  const monPedDarkParts: THREE.BufferGeometry[] = [];
  const monPedPearlParts: THREE.BufferGeometry[] = [];
  const monPedCyanParts: THREE.BufferGeometry[] = [];
  const monPedPurpleParts: THREE.BufferGeometry[] = [];

  const monCoreGeo = trackGeo(new THREE.OctahedronGeometry(0.46, 0));
  const monCageGeo = trackGeo(new THREE.IcosahedronGeometry(0.68, 0));
  const monOuterGyroGeo = trackGeo(new THREE.TorusGeometry(1.14, 0.032, 8, 36));
  const monInnerGyroGeo = trackGeo(new THREE.TorusGeometry(0.88, 0.028, 8, 32));
  const monBeamGeo = trackGeo(new THREE.CylinderGeometry(1.06, 0.64, 2.35, 20, 1, true));
  const monBadgeGeo = trackGeo(new THREE.PlaneGeometry(2.2, 1.1));

  for (let i = 0; i < plazaMonumentSpecs.length; i += 1) {
    const ms = plazaMonumentSpecs[i];

    // 台座の静的ジオメトリをマテリアル別に結合してドローコール最小化
    const pedBot = scaleGeometryUvs(new THREE.CylinderGeometry(1.26, 1.38, 0.24, 20), 3.0, 0.3);
    pedBot.translate(ms.x, topY + 0.12, ms.z);
    monPedDarkParts.push(pedBot);

    const pedMid = scaleGeometryUvs(new THREE.CylinderGeometry(1.02, 1.18, 0.26, 20), 2.6, 0.3);
    pedMid.translate(ms.x, topY + 0.37, ms.z);
    monPedPearlParts.push(pedMid);

    const pedTop = scaleGeometryUvs(new THREE.CylinderGeometry(0.86, 0.96, 0.12, 20), 2.2, 0.2);
    pedTop.translate(ms.x, topY + 0.56, ms.z);
    monPedDarkParts.push(pedTop);

    // 4 方向の斜めスタビライザーフィン
    for (let f = 0; f < 4; f += 1) {
      const fa = (f / 4) * Math.PI * 2 + Math.PI * 0.25;
      const fin = scaleGeometryUvs(new THREE.BoxGeometry(0.14, 0.44, 0.48), 0.3, 0.4);
      fin.rotateY(fa);
      fin.translate(ms.x + Math.sin(fa) * 1.16, topY + 0.28, ms.z + Math.cos(fa) * 1.16);
      monPedPearlParts.push(fin);
    }

    // 台座上面シアン＆パープル二重発光プロジェクターリング
    const pRingOuter = new THREE.TorusGeometry(1.08, 0.036, 8, 36);
    pRingOuter.rotateX(Math.PI * 0.5);
    pRingOuter.translate(ms.x, topY + 0.515, ms.z);
    monPedCyanParts.push(pRingOuter);

    const pRingInner = new THREE.TorusGeometry(0.74, 0.03, 8, 30);
    pRingInner.rotateX(Math.PI * 0.5);
    pRingInner.translate(ms.x, topY + 0.635, ms.z);
    monPedPurpleParts.push(pRingInner);

    // 動的回転ホログラム・エネルギーコア＋ジャイロリング＋ミニホロ案内サイン
    const standRoot = new THREE.Group();
    standRoot.name = `VrPlazaHoloMonument_${i}`;
    standRoot.position.set(ms.x, topY, ms.z);
    group.add(standRoot);

    const beamMesh = new THREE.Mesh(monBeamGeo, holoBeamMat);
    beamMesh.position.y = 1.78;
    beamMesh.castShadow = false;
    standRoot.add(beamMesh);

    const coreBaseY = 2.02;
    const corePivot = new THREE.Group();
    corePivot.position.y = coreBaseY;
    standRoot.add(corePivot);

    const coreMesh = new THREE.Mesh(monCoreGeo, coreCrystalMat);
    coreMesh.scale.set(1.0, 1.38, 1.0);
    coreMesh.castShadow = false;
    corePivot.add(coreMesh);

    const cageMesh = new THREE.Mesh(monCageGeo, coreCageMat);
    cageMesh.castShadow = false;
    corePivot.add(cageMesh);

    const outerGyro = new THREE.Mesh(monOuterGyroGeo, monumentPurpleRingMat);
    outerGyro.rotation.set(0.48, 0, 0.28);
    outerGyro.castShadow = false;
    corePivot.add(outerGyro);

    const innerGyro = new THREE.Mesh(monInnerGyroGeo, holoRingCyanMat);
    innerGyro.rotation.set(-0.52, 0.35, -0.22);
    innerGyro.castShadow = false;
    corePivot.add(innerGyro);

    const badgeBaseY = 3.55;
    const badgeMesh = new THREE.Mesh(
      monBadgeGeo,
      ms.variant === 'battle' ? monumentBattleBadgeMat : monumentRankingBadgeMat,
    );
    badgeMesh.position.y = badgeBaseY;
    badgeMesh.rotation.y = ms.yaw;
    badgeMesh.renderOrder = 3;
    badgeMesh.castShadow = false;
    standRoot.add(badgeMesh);

    plazaMonuments.push({
      corePivot,
      baseY: coreBaseY,
      coreMesh,
      cageMesh,
      outerGyro,
      innerGyro,
      badgeMesh,
      badgeBaseY,
      phase: i * Math.PI * 0.85,
    });

    registerBoxCollider(
      ms.id,
      ms.x,
      ms.z,
      2.52,
      2.52,
      topY,
      topY + 3.8,
      0,
    );
  }

  addStaticMesh(
    group,
    mergeSimpleGeometries(monPedDarkParts, true),
    darkTitaniumMat,
    'VrPlazaMonumentDarkBases',
  );
  addStaticMesh(
    group,
    mergeSimpleGeometries(monPedPearlParts, true),
    pearlPanelMat,
    'VrPlazaMonumentPearlBodies',
    true,
  );
  addStaticMesh(
    group,
    mergeSimpleGeometries(monPedCyanParts, true),
    cyanNeonMat,
    'VrPlazaMonumentCyanRings',
  );
  addStaticMesh(
    group,
    mergeSimpleGeometries(monPedPurpleParts, true),
    purpleNeonMat,
    'VrPlazaMonumentPurpleRings',
  );

  // 低背サイドインフォメーションキオスク 2 基（全高 2.05m、広場西外周へ整列配置し正面視線・動線を一切遮らない）
  const sideKioskSpecs: ReadonlyArray<{
    readonly id: string;
    readonly x: number;
    readonly z: number;
    readonly yaw: number;
    readonly useRanking: boolean;
  }> = [
    { id: 'vr_arena_guide_sign_gate', x: 76.6, z: 37.8, yaw: -Math.PI * 0.42, useRanking: true },
    { id: 'vr_arena_guide_sign_plaza', x: 76.8, z: 25.4, yaw: -Math.PI * 0.34, useRanking: false },
  ];

  for (let i = 0; i < sideKioskSpecs.length; i += 1) {
    const sp = sideKioskSpecs[i];
    const kiosk = new THREE.Group();
    kiosk.name = `VrLowSideInfoKiosk_${i}`;
    kiosk.position.set(sp.x, topY, sp.z);
    kiosk.rotation.y = sp.yaw;
    group.add(kiosk);

    const kBase = new THREE.Mesh(
      trackGeo(scaleGeometryUvs(new THREE.BoxGeometry(1.72, 0.22, 0.44), 0.8, 0.2)),
      darkTitaniumMat,
    );
    kBase.position.y = 0.11;
    kBase.castShadow = false;
    kiosk.add(kBase);

    const kBody = new THREE.Mesh(
      trackGeo(scaleGeometryUvs(new THREE.BoxGeometry(1.58, 1.72, 0.22), 0.9, 1.0)),
      pearlPanelMat,
    );
    kBody.position.y = 1.08;
    kBody.castShadow = false;
    kiosk.add(kBody);

    const kTopLed = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.64, 0.055, 0.26)), cyanNeonMat);
    kTopLed.position.y = 1.97;
    kTopLed.castShadow = false;
    kiosk.add(kTopLed);

    const screenMat = sp.useRanking ? bigVisionMat : holoMonitorMat;
    const screenF = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(1.42, 0.94)), screenMat);
    screenF.position.set(0, 1.32, 0.142);
    screenF.castShadow = false;
    kiosk.add(screenF);

    const screenB = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(1.42, 0.94)), screenMat);
    screenB.position.set(0, 1.32, -0.142);
    screenB.rotation.y = Math.PI;
    screenB.castShadow = false;
    kiosk.add(screenB);

    registerBoxCollider(sp.id, sp.x, sp.z, 1.76, 0.48, topY, topY + 2.1, sp.yaw);
  }

  // =========================================================================
  // 1-G. 昼・夕・夜ライティング連動 ＆ 毎フレームゼロアロケーション更新
  // =========================================================================
  let nightFactor = 0;
  let elapsedSec = 0;
  const particleScratch = new THREE.Object3D();
  const fighterScratch = new THREE.Object3D();

  const applyNightFactor = (factor: number): void => {
    nightFactor = clamp01(factor);
    pearlPanelMat.emissiveIntensity = 0.34 - nightFactor * 0.08;
    counterTopMat.emissiveIntensity = 0.34 - nightFactor * 0.06;
    darkTitaniumMat.emissiveIntensity = 0.22 - nightFactor * 0.04;
    darkSilverMetalMat.emissiveIntensity = 0.14 - nightFactor * 0.04;
    darkSilverMetalMat.envMapIntensity = 1.08 - nightFactor * 0.24;
    cleanFloorMat.emissiveIntensity = 0.28 + nightFactor * 0.14;
    labWallMat.emissiveIntensity = 0.42 + nightFactor * 0.42;
    atriumWarmPanelMat.emissiveIntensity = 0.72 + nightFactor * 0.62;
    facadeGlassMat.emissiveIntensity = 0.22 + nightFactor * 0.24;
    pavilionGlassMat.emissiveIntensity = 0.2 + nightFactor * 0.22;
    cyanNeonMat.emissiveIntensity = 1.08 + nightFactor * 0.85;
    iceBlueNeonMat.emissiveIntensity = 0.96 + nightFactor * 0.78;
    purpleNeonMat.emissiveIntensity = 0.58 + nightFactor * 1.12;
    warmWhiteIllumMat.emissiveIntensity = 0.42 + nightFactor * 1.18;
    crystalLeafMat.emissiveIntensity = 0.28 + nightFactor * 0.92;
    crystalLeafMat.opacity = 0.8 + nightFactor * 0.14;
    monumentPurpleRingMat.emissiveIntensity = 0.85 + nightFactor * 0.78;
    pylonHoloFlagMat.opacity = 0.88 + nightFactor * 0.09;
    monumentBattleBadgeMat.opacity = 0.9 + nightFactor * 0.08;
    monumentRankingBadgeMat.opacity = 0.9 + nightFactor * 0.08;
    warmCoveMat.emissiveIntensity = 1.05 + nightFactor * 0.75;
    logoSignMat.emissiveIntensity = 0.92 + nightFactor * 0.56;
    bigVisionMat.emissiveIntensity = 0.78 + nightFactor * 0.42;
    holoMonitorMat.emissiveIntensity = 0.92 + nightFactor * 0.45;
    holoRingCyanMat.emissiveIntensity = 1.05 + nightFactor * 0.68;
    holoRingBlueMat.emissiveIntensity = 0.96 + nightFactor * 0.62;
    coreCrystalMat.emissiveIntensity = 1.2 + nightFactor * 0.75;
    holoBeamMat.opacity = 0.13 + nightFactor * 0.08;
    rooftopHoloLogoMat.opacity = 0.96 + nightFactor * 0.03;
    kacchoHoloShellMat.emissiveIntensity = 0.62 + nightFactor * 0.48;
    kacchoHoloAccentMat.emissiveIntensity = 0.56 + nightFactor * 0.46;
    kacchoHoloFaceMat.opacity = 0.96;
    holoFighterMat.emissiveIntensity = 0.68 + nightFactor * 0.46;
    holoFighterMat.opacity = 0.88 + nightFactor * 0.08;
    particleMat.opacity = 0.42 + nightFactor * 0.36;
    applyArenaBuildingLighting(nightFactor);
    applyHeroMechLighting(nightFactor);
    conciergeAndroid.setNightFactor(nightFactor);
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

  const updateHoloFighters = (t: number): void => {
    for (let i = 0; i < fighterOrbits.length; i += 1) {
      const f = fighterOrbits[i];
      const a = f.phase + t * f.angularSpeed;
      const px = f.centerX + Math.cos(a) * f.radiusX;
      const pz = f.centerZ + Math.sin(a) * f.radiusZ;
      const py = f.centerY + Math.sin(a * 2.0 + i) * f.bobAmp;

      const vx = -Math.sin(a) * f.radiusX * f.angularSpeed;
      const vz = Math.cos(a) * f.radiusZ * f.angularSpeed;
      const vy = Math.cos(a * 2.0 + i) * f.bobAmp * 2.0 * f.angularSpeed;
      const yaw = Math.atan2(vx, vz);
      const horizSpeed = Math.max(0.1, Math.hypot(vx, vz));
      const pitch = -Math.atan2(vy, horizSpeed) * 0.55;
      const bankRoll = (f.angularSpeed >= 0 ? -0.34 : 0.34);

      fighterScratch.position.set(px, py, pz);
      fighterScratch.rotation.set(pitch, yaw, bankRoll, 'YXZ');
      fighterScratch.scale.setScalar(f.scale);
      fighterScratch.updateMatrix();
      holoFighterInst.setMatrixAt(i, fighterScratch.matrix);
    }
    holoFighterInst.instanceMatrix.needsUpdate = true;
  };

  updateParticles(0);
  updateHoloFighters(0);

  return {
    group,
    roofMechMount,
    loadOptionalRoofMechGlb,
    setNightFactor: applyNightFactor,
    setDiverRank: (rank: VrDiverRank) => {
      if (isDisposed) return;
      conciergeAndroid.setDiverRank(rank);
    },
    update: (dt: number, playerX?: number, playerZ?: number) => {
      if (isDisposed || !group.visible) return;
      const safeDt = Math.min(0.05, Math.max(0, dt));
      elapsedSec += safeDt;

      // 屋上守護神機まわりの多重回転エネルギーリング
      outerEnergyRing.rotation.y += safeDt * 0.36;
      outerEnergyRing.rotation.z = 0.24 + Math.sin(elapsedSec * 0.7) * 0.08;
      midLogoRing.rotation.y -= safeDt * 0.54;
      midLogoRing.rotation.x = -0.42 + Math.cos(elapsedSec * 0.9) * 0.1;
      innerOrbitRing.rotation.z += safeDt * 0.82;

      // 屋上中央「ZERO / FRONTIER」透過空間ホログラムロゴの穏やかな浮遊＆呼吸
      roofHoloLogoGroup.position.y =
        roofHoloLogoBaseY + Math.sin(elapsedSec * 1.15) * 0.32;
      roofHoloLogoGroup.rotation.y =
        -Math.PI * 0.5 + Math.sin(elapsedSec * 0.45) * 0.06;
      roofLogoScanRing.rotation.z += safeDt * 0.65;

      // 屋上右翼カッチョ立体ホログラムの親しみやすい浮遊・揺れ・耳ピクピク演出
      kacchoHoloRoot.position.y =
        kacchoHoloBaseY + Math.sin(elapsedSec * 1.55 + 0.9) * 0.38;
      kacchoHoloRoot.rotation.y =
        kacchoBaseYaw + Math.sin(elapsedSec * 0.72) * 0.18;
      kacchoHoloRoot.rotation.z = Math.sin(elapsedSec * 1.1) * 0.07;
      kacchoEarPivots[0].rotation.z = 0.24 + Math.sin(elapsedSec * 2.4) * 0.08;
      kacchoEarPivots[1].rotation.z = -0.24 - Math.sin(elapsedSec * 2.4 + 0.4) * 0.08;
      kacchoAntiGravOuter.rotation.z += safeDt * 0.75;
      kacchoAntiGravInner.rotation.z -= safeDt * 1.1;

      // フォールバックホログラム・サイバーコア または 15m 守護神機 GLB 呼吸発光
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
        const mechPulse = 0.94 + Math.sin(elapsedSec * 2.1) * 0.06;
        const mechMult = (0.95 + nightFactor * 0.55) * mechPulse;
        const mats = loadedMechInstance.materials;
        for (let i = 0; i < mats.length; i += 1) {
          mats[i].material.emissiveIntensity = mats[i].baseEmissiveIntensity * mechMult;
        }
      }

      // 広場サイドのミニホロ展示スタンド 2 基（エネルギーコア浮遊＋二重ジャイロ逆回転）
      for (let i = 0; i < plazaMonuments.length; i += 1) {
        const mon = plazaMonuments[i];
        const dir = i % 2 === 0 ? 1 : -1;
        mon.corePivot.position.y =
          mon.baseY + Math.sin(elapsedSec * 1.4 + mon.phase) * 0.14;
        mon.coreMesh.rotation.y += safeDt * 0.72 * dir;
        mon.cageMesh.rotation.y -= safeDt * 0.46 * dir;
        mon.cageMesh.rotation.x = Math.sin(elapsedSec * 0.7 + mon.phase) * 0.24;
        mon.outerGyro.rotation.y += safeDt * 0.52 * dir;
        mon.outerGyro.rotation.z = 0.28 + Math.sin(elapsedSec * 0.85 + mon.phase) * 0.12;
        mon.innerGyro.rotation.y -= safeDt * 0.78 * dir;
        mon.innerGyro.rotation.x = -0.52 + Math.cos(elapsedSec * 1.05 + mon.phase) * 0.12;
        mon.badgeMesh.position.y =
          mon.badgeBaseY + Math.sin(elapsedSec * 1.1 + mon.phase) * 0.08;
      }

      // フォールバック表示時のみ旧展示パビリオン VR ダイブポッド 4 基の回転リングを更新
      if (proceduralExteriorGroup.visible) {
        for (let i = 0; i < podOuterRings.length; i += 1) {
          const dir = i % 2 === 0 ? 1 : -1;
          podOuterRings[i].rotation.y += safeDt * 0.85 * dir;
          podInnerRings[i].rotation.y -= safeDt * 1.25 * dir;
        }
      }

      // 呼吸するネオンパルス
      const pulse = 0.92 + Math.sin(elapsedSec * 2.6) * 0.08;
      holoRingCyanMat.emissiveIntensity = (1.05 + nightFactor * 0.68) * pulse;
      monumentPurpleRingMat.emissiveIntensity = (0.85 + nightFactor * 0.78) * (0.94 + Math.cos(elapsedSec * 2.1) * 0.06);

      // 周回ホログラム戦闘機3機＆上昇光粒子（ゼロアロケーション）
      updateHoloFighters(elapsedSec);
      updateParticles(elapsedSec);

      // VR 受付コンシェルジュ・アンドロイド（待機呼吸・瞬き・7m接近挨拶）
      conciergeAndroid.update(safeDt, playerX, playerZ);
    },
    dispose: () => {
      if (isDisposed) return;
      isDisposed = true;
      glbLoadToken += 1;
      buildingLoadToken += 1;

      conciergeAndroid.dispose();
      collisionWorld.removeWalkableSurface(deckWalkableId);
      registry.dispose();

      clearLoadedArenaBuilding();
      disposeVrAssetModelEntry('arena_building');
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
      color: 0xf4f9ff,
      map: vrTex.pearlPanelMap,
      roughnessMap: vrTex.pearlPanelRoughnessMap,
      bumpMap: vrTex.pearlPanelBumpMap,
      bumpScale: 0.012,
      emissive: new THREE.Color(0x203349),
      emissiveIntensity: 0.3,
      roughness: 0.38,
      metalness: 0.14,
      envMapIntensity: 0.96,
    }),
  );

  const titaniumFrameMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x465d78,
      map: vrTex.pearlPanelMap,
      roughnessMap: vrTex.pearlPanelRoughnessMap,
      bumpMap: vrTex.pearlPanelBumpMap,
      bumpScale: 0.012,
      emissive: new THREE.Color(0x142233),
      emissiveIntensity: 0.2,
      roughness: 0.44,
      metalness: 0.28,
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

  const boardChassis = new THREE.Mesh(
    trackGeo(scaleGeometryUvs(new THREE.BoxGeometry(3.52, 1.96, 0.34), 1.8, 1.0)),
    titaniumFrameMat,
  );
  boardChassis.position.set(0, 2.74, 0);
  boardChassis.castShadow = false;
  group.add(boardChassis);

  const topTrim = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.62, 0.08, 0.4)), cyanTrimMat);
  topTrim.position.set(0, 3.76, 0);
  topTrim.castShadow = false;
  group.add(topTrim);

  const botTrim = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.62, 0.08, 0.4)), cyanTrimMat);
  botTrim.position.set(0, 1.72, 0);
  botTrim.castShadow = false;
  group.add(botTrim);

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
    pearlBodyMat.emissiveIntensity = 0.3 - nightFactor * 0.06;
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

      const pulse = 0.88 + Math.sin(elapsedSec * 2.8) * 0.12;
      cyanTrimMat.emissiveIntensity = (0.95 + nightFactor * 1.05) * pulse;
      crownHoloMat.emissiveIntensity =
        (1.15 + nightFactor * 0.95) * (0.9 + Math.cos(elapsedSec * 2.2) * 0.1);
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
