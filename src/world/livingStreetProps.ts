import * as THREE from 'three';
import { CITY_METRICS, type CollisionWorld } from './collisionWorld';
import { JAPANESE_CITY_PLACEMENTS } from './cityLayout';
import type { PlacedAssetFootprint } from './cityBuilder';
import type { PropAoAnchorSpecs } from './japaneseProps';
import { mergeSimpleGeometries } from './infraGeometry';
import { isSharedPbrTexture, type SharedPbrTexturePack } from './sharedPbrTextures';
import type { PropImpactSystem } from './propImpactSystem';

export interface LivingStreetPropsOptions {
  sharedPbr?: SharedPbrTexturePack;
  propAoAnchors?: PropAoAnchorSpecs;
  collisionWorld?: CollisionWorld;
  propImpactSystem?: PropImpactSystem;
}

export interface LivingStreetPropsStats {
  acUnitCount: number;
  recycleBinCount: number;
  parkEdgingBlockCount: number;
  drawCalls: number;
}

export interface LivingStreetPropsHandle {
  group: THREE.Group;
  stats: LivingStreetPropsStats;
  /** cityBuilder ロード完了後の実測フットプリントへ室外機・ペア自販機横ゴミ箱を精密同期する */
  syncAssetFootprint: (footprint: PlacedAssetFootprint) => void;
  /** WeatherController 雨天濡れ連動対象の石材マテリアル */
  getWettableMaterials: () => THREE.MeshStandardMaterial[];
  dispose: () => void;
}

type WallSide = '+x' | '-x' | '+z' | '-z';

interface AcMountSpec {
  instanceId: string;
  side: WallSide;
  /** 壁面長さ方向の位置オフセット係数 (-0.35..+0.35) */
  alongFrac: number;
}

interface UvRect {
  u0: number;
  u1: number;
  v0: number;
  v1: number;
}

// 512x512 共有アトラスの 4 象限 UV（各セル内側 4px パディングでミップマップ滲み防止）
const UV_AC_FRONT: UvRect = { u0: 0.008, u1: 0.492, v0: 0.508, v1: 0.992 };
const UV_AC_SIDE: UvRect = { u0: 0.508, u1: 0.992, v0: 0.508, v1: 0.992 };
const UV_BIN_FRONT: UvRect = { u0: 0.008, u1: 0.492, v0: 0.008, v1: 0.492 };
const UV_BIN_SIDE: UvRect = { u0: 0.508, u1: 0.992, v0: 0.008, v1: 0.492 };

/**
 * 市街地・外周の住宅・店舗 GLB 20棟に対するエアコン室外機 28台の壁際密着配置定義。
 * すべて歩道・車道から離れた側面または裏面壁へ配置し、通行の邪魔にならないようにする。
 */
const AC_MOUNT_SPECS: readonly AcMountSpec[] = [
  // 内側コア 12棟（20台）
  { instanceId: 'nw_inakaya_restaurant', side: '-x', alongFrac: -0.18 },
  { instanceId: 'nw_inakaya_restaurant', side: '-x', alongFrac: 0.18 },
  // nw_milestone_house は PHASE 5-HOME1 主人公の自宅＆ガレージへ差し替え済み
  { instanceId: 'ne_japanese_house_1', side: '-z', alongFrac: -0.15 },
  { instanceId: 'ne_japanese_house_2', side: '-z', alongFrac: 0.15 },
  { instanceId: 'ne_psx_japanese_house_1', side: '-z', alongFrac: -0.18 },
  { instanceId: 'ne_psx_japanese_house_1', side: '+x', alongFrac: -0.15 },
  { instanceId: 'ne_tokyo_house_1', side: '+x', alongFrac: -0.16 },
  { instanceId: 'ne_tokyo_house_1', side: '+x', alongFrac: 0.18 },
  { instanceId: 'sw_japanese_house', side: '-z', alongFrac: 0.15 },
  { instanceId: 'sw_milestone_house', side: '-z', alongFrac: -0.20 },
  { instanceId: 'sw_milestone_house', side: '-z', alongFrac: 0.20 },
  { instanceId: 'sw_shoe_store', side: '-z', alongFrac: -0.18 },
  { instanceId: 'sw_shoe_store', side: '-z', alongFrac: 0.18 },
  { instanceId: 'se_japanese_house', side: '-z', alongFrac: -0.15 },
  { instanceId: 'se_psx_japanese_house', side: '-z', alongFrac: -0.18 },
  { instanceId: 'se_psx_japanese_house', side: '-z', alongFrac: 0.18 },
  { instanceId: 'se_tokyo_house', side: '-x', alongFrac: -0.18 },
  { instanceId: 'se_tokyo_house', side: '-x', alongFrac: 0.18 },
  // 外周エリア 8棟（8台）
  { instanceId: 'ext_nw_milestone_house', side: '-z', alongFrac: 0.12 },
  { instanceId: 'ext_nw_inakaya', side: '-x', alongFrac: 0.10 },
  { instanceId: 'ext_w_north_house', side: '-z', alongFrac: 0.12 },
  { instanceId: 'ext_w_south_psx_house', side: '-z', alongFrac: -0.12 },
  { instanceId: 'ext_e_north_house', side: '-z', alongFrac: 0.12 },
  { instanceId: 'ext_e_south_milestone_house', side: '-z', alongFrac: -0.12 },
  { instanceId: 'ext_sw_shoe_store', side: '-x', alongFrac: 0.12 },
  { instanceId: 'ext_se_psx_house', side: '+x', alongFrac: -0.12 },
];

const PAIRED_VENDING_IDS = new Set([
  'prop_vending_nw',
  'prop_vending_se',
  'prop_vending_sw',
]);

/**
 * PHASE 5-G4e: 日本らしい生活感小物（エアコン室外機・自販機横リサイクルボックス・公園遊歩道見切り縁石）。
 *
 * M1 iPad Air (8GB / 60FPS) パフォーマンス設計:
 * - すべて InstancedMesh バッチ化（計 +3 DC）
 * - 室外機＆リサイクルボックスは 512x512 共有アトラス 1 枚（+Mip 約 1.33 MB）＋ 5-G4c 共有金属 PBR 再利用
 * - 公園見切り縁石は 5-G4a 共有石材 PBR 再利用（追加 VRAM 0 MB）
 * - castShadow 追加 0 / コライダー追加 0（既存 OBB・自販機インタラクション・歩道動線を完全保護）
 */
export function buildLivingStreetProps(
  scene: THREE.Scene,
  maxAnisotropy: number,
  options?: LivingStreetPropsOptions,
): LivingStreetPropsHandle {
  const root = new THREE.Group();
  root.name = 'LivingStreetProps5G4e';
  scene.add(root);

  const aniso = Math.min(4, Math.max(1, maxAnisotropy));
  const sharedPbr = options?.sharedPbr;

  const ownedGeos: THREE.BufferGeometry[] = [];
  const ownedMats: THREE.Material[] = [];
  const ownedTexs: THREE.Texture[] = [];
  const ownedInsts: THREE.InstancedMesh[] = [];
  const wettableMats: THREE.MeshStandardMaterial[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    ownedGeos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    ownedMats.push(m);
    return m;
  };
  const trackTex = <T extends THREE.Texture>(t: T): T => {
    ownedTexs.push(t);
    return t;
  };

  // =========================================================================
  // 共有 512x512 生活感小物アトラス（室外機＋リサイクルボックス共用 / 1 枚）
  // =========================================================================
  const atlasTex = trackTex(createLivingPropsAtlasTexture(aniso));

  const paintedMetalPropsMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: atlasTex,
      normalMap: sharedPbr?.galvanizedMetalNormalMap ?? null,
      normalScale: new THREE.Vector2(0.18, 0.18),
      roughnessMap: sharedPbr?.galvanizedMetalRoughnessMap ?? null,
      roughness: 0.62,
      metalness: 0.22,
      envMapIntensity: 0.82,
      fog: true,
    }),
  );

  // =========================================================================
  // 1. エアコン室外機（28台 / 1 DC InstancedMesh / 壁際密着）
  // =========================================================================
  const acGeo = trackGeo(createAcOutdoorUnitGeometry());
  const acInst = new THREE.InstancedMesh(
    acGeo,
    paintedMetalPropsMat,
    AC_MOUNT_SPECS.length,
  );
  acInst.name = 'AcOutdoorUnits5G4e';
  acInst.castShadow = false;
  acInst.receiveShadow = true;
  acInst.frustumCulled = false;

  const acIndicesByBuilding = new Map<string, number[]>();
  const placementById = new Map(
    JAPANESE_CITY_PLACEMENTS.map((p) => [p.instanceId, p]),
  );

  const dummy = new THREE.Object3D();

  const applyAcTransform = (
    idx: number,
    spec: AcMountSpec,
    cx: number,
    cz: number,
    width: number,
    depth: number,
    rotationY: number,
    groundY: number,
  ): void => {
    // 室外機奥行 0.30m（背面から 1cm 壁へ埋め込んで隙間ゼロ密着）
    const halfUnitDepth = 0.14;
    let lx = 0;
    let lz = 0;
    let localYaw = 0;

    if (spec.side === '+x') {
      lx = width * 0.5 + halfUnitDepth;
      lz = depth * spec.alongFrac;
      localYaw = Math.PI * 0.5;
    } else if (spec.side === '-x') {
      lx = -(width * 0.5 + halfUnitDepth);
      lz = depth * spec.alongFrac;
      localYaw = -Math.PI * 0.5;
    } else if (spec.side === '+z') {
      lx = width * spec.alongFrac;
      lz = depth * 0.5 + halfUnitDepth;
      localYaw = 0;
    } else {
      lx = width * spec.alongFrac;
      lz = -(depth * 0.5 + halfUnitDepth);
      localYaw = Math.PI;
    }

    const cosR = Math.cos(rotationY);
    const sinR = Math.sin(rotationY);
    const wx = cx + lx * cosR + lz * sinR;
    const wz = cz - lx * sinR + lz * cosR;

    dummy.position.set(wx, groundY, wz);
    dummy.rotation.set(0, rotationY + localYaw, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    acInst.setMatrixAt(idx, dummy.matrix);
  };

  for (let i = 0; i < AC_MOUNT_SPECS.length; i += 1) {
    const spec = AC_MOUNT_SPECS[i];
    const list = acIndicesByBuilding.get(spec.instanceId) ?? [];
    list.push(i);
    acIndicesByBuilding.set(spec.instanceId, list);

    const p = placementById.get(spec.instanceId);
    if (p) {
      const phW = p.placeholderFootprint?.width ?? 7.0;
      const phD = p.placeholderFootprint?.depth ?? 7.0;
      const groundY = p.groundSurfaceY ?? 0.0;
      applyAcTransform(i, spec, p.x, p.z, phW, phD, p.rotationY, groundY);
    } else {
      dummy.position.set(0, -50, 0);
      dummy.scale.set(0.001, 0.001, 0.001);
      dummy.updateMatrix();
      acInst.setMatrixAt(i, dummy.matrix);
    }
  }
  acInst.instanceMatrix.needsUpdate = true;
  ownedInsts.push(acInst);
  root.add(acInst);

  // =========================================================================
  // 2. 自販機横のリサイクルボックス（全13基 / 1 DC InstancedMesh / 2穴投入口）
  // =========================================================================
  interface BinAnchor {
    id: string;
    x: number;
    z: number;
    yaw: number;
    baseY: number;
    halfMachineWidth: number;
    /** 1 = 自販機に向かって右側(+localX), -1 = 左側(-localX) */
    sideSign: number;
  }

  const binAnchors: BinAnchor[] = [];
  const pairedBinIndexById = new Map<string, number>();

  // 2a. 内側街区のペア自販機 3基（cityLayout.ts）
  for (const p of JAPANESE_CITY_PLACEMENTS) {
    if (!PAIRED_VENDING_IDS.has(p.instanceId)) continue;
    pairedBinIndexById.set(p.instanceId, binAnchors.length);
    // ペア自販機はローカル幅約 2.1m（実測ロード後に syncAssetFootprint で精密同期）
    binAnchors.push({
      id: p.instanceId,
      x: p.x,
      z: p.z,
      yaw: p.rotationY,
      baseY: p.groundSurfaceY ?? CITY_METRICS.sidewalkHeight,
      halfMachineWidth: 1.06,
      sideSign: 1,
    });
  }

  // 2b. 共有 GLB 単体自販機 10基（japaneseProps.ts 単一ソース共有）
  const singleVms = options?.propAoAnchors?.vendingMachines ?? [];
  for (const vm of singleVms) {
    binAnchors.push({
      id: vm.id,
      x: vm.x,
      z: vm.z,
      yaw: vm.yaw,
      baseY: vm.baseY,
      // 単体自販機 OBB 幅 0.98m -> 半幅 0.49m
      halfMachineWidth: 0.49,
      sideSign: 1,
    });
  }

  const binGeo = trackGeo(createRecycleBinGeometry());
  const binInst = new THREE.InstancedMesh(
    binGeo,
    paintedMetalPropsMat,
    Math.max(1, binAnchors.length),
  );
  binInst.name = 'VendingRecycleBins5G4e';
  binInst.castShadow = false;
  binInst.receiveShadow = true;
  binInst.frustumCulled = false;

  const binColliderIds: string[] = [];
  const collisionWorld = options?.collisionWorld;
  const propImpactSystem = options?.propImpactSystem;

  const applyBinTransform = (
    idx: number,
    a: BinAnchor,
  ): { wx: number; wz: number } => {
    // ゴミ箱幅 0.42m（半幅 0.21m）を自販機側面から 3cm 隙間のみで密着配置
    // 前後オフセット +0.10m で自販機前面と面一に揃え、前面購入インタラクション＆歩道通行を完全維持
    const lx = a.sideSign * (a.halfMachineWidth + 0.24);
    const lz = 0.08;
    const cosY = Math.cos(a.yaw);
    const sinY = Math.sin(a.yaw);
    const wx = a.x + lx * cosY + lz * sinY;
    const wz = a.z - lx * sinY + lz * cosY;

    dummy.position.set(wx, a.baseY, wz);
    dummy.rotation.set(0, a.yaw, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    binInst.setMatrixAt(idx, dummy.matrix);
    return { wx, wz };
  };

  const binPositions: Array<{ wx: number; wz: number }> = [];
  for (let i = 0; i < binAnchors.length; i += 1) {
    const a = binAnchors[i];
    const pos = applyBinTransform(i, a);
    binPositions.push(pos);
    const colId = `living_bin_${i}`;
    if (collisionWorld) {
      collisionWorld.upsertCollider(
        colId,
        pos.wx,
        pos.wz,
        0.42,
        0.36,
        a.yaw,
        a.baseY,
        a.baseY + 0.88,
        true,
      );
      binColliderIds.push(colId);
    }
  }
  binInst.instanceMatrix.needsUpdate = true;
  ownedInsts.push(binInst);
  root.add(binInst);

  if (propImpactSystem) {
    for (let i = 0; i < binAnchors.length; i += 1) {
      const a = binAnchors[i];
      const pos = binPositions[i];
      propImpactSystem.registerProp({
        colliderId: `living_bin_${i}`,
        category: 'bin',
        tier: 'light',
        kind: 'pole_fall',
        pivotX: pos.wx,
        pivotY: a.baseY,
        pivotZ: pos.wz,
        heightMeters: 0.88,
        instancedParts: [{ mesh: binInst, index: i }],
      });
    }
  }

  // =========================================================================
  // 3. さくら中央公園 遊歩道の石材見切り縁石（1 DC InstancedMesh / 既存石材共有PBR再利用）
  // =========================================================================
  const edgingRuns = buildParkEdgingSegments();
  const edgingBlocks: Array<{
    x: number;
    z: number;
    len: number;
    yaw: number;
  }> = [];

  // 約 2.0m 単位の石材見切りブロックへ分割することで、共有 curbColorMap（1m目地）を歪みなく配置
  for (const run of edgingRuns) {
    const dx = run.x1 - run.x0;
    const dz = run.z1 - run.z0;
    const totalLen = Math.hypot(dx, dz);
    if (totalLen < 0.35) continue;
    const yaw = Math.atan2(-dz, dx);
    const count = Math.max(1, Math.round(totalLen / 2.0));
    const stepLen = totalLen / count;
    for (let k = 0; k < count; k += 1) {
      const t = (k + 0.5) / count;
      edgingBlocks.push({
        x: run.x0 + dx * t,
        z: run.z0 + dz * t,
        len: stepLen,
        yaw,
      });
    }
  }

  const edgingGeo = trackGeo(createStoneEdgingBlockGeometry());
  const edgingMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd8d5cc,
      map: sharedPbr?.curbColorMap ?? null,
      normalMap: sharedPbr?.archConcreteNormalMap ?? null,
      normalScale: new THREE.Vector2(0.42, 0.42),
      roughnessMap: sharedPbr?.groundSurfaceRoughnessMap ?? null,
      roughness: 0.90,
      metalness: 0.03,
      envMapIntensity: 0.80,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
      fog: true,
    }),
  );
  wettableMats.push(edgingMat);

  const edgingInst = new THREE.InstancedMesh(
    edgingGeo,
    edgingMat,
    Math.max(1, edgingBlocks.length),
  );
  edgingInst.name = 'ParkWalkwayStoneEdging5G4e';
  edgingInst.castShadow = false;
  edgingInst.receiveShadow = true;
  edgingInst.frustumCulled = false;

  // 芝生 Y=0.007 / 遊歩道 Y=0.014 に対し、底面 Y=0.004・天端 Y=0.056（+4.2cm 低背段差）で Zファイティング完全防止
  const EDGING_BASE_Y = 0.004;
  for (let i = 0; i < edgingBlocks.length; i += 1) {
    const b = edgingBlocks[i];
    dummy.position.set(b.x, EDGING_BASE_Y, b.z);
    dummy.rotation.set(0, b.yaw, 0);
    dummy.scale.set(b.len, 1, 1);
    dummy.updateMatrix();
    edgingInst.setMatrixAt(i, dummy.matrix);
  }
  edgingInst.instanceMatrix.needsUpdate = true;
  ownedInsts.push(edgingInst);
  root.add(edgingInst);

  // =========================================================================
  // ロード完了後の建物・ペア自販機実測フットプリント精密同期
  // =========================================================================
  const syncAssetFootprint = (footprint: PlacedAssetFootprint): void => {
    const acList = acIndicesByBuilding.get(footprint.instanceId);
    if (acList && acList.length > 0) {
      for (const idx of acList) {
        const spec = AC_MOUNT_SPECS[idx];
        applyAcTransform(
          idx,
          spec,
          footprint.cx,
          footprint.cz,
          footprint.width,
          footprint.depth,
          footprint.rotationY,
          footprint.groundY,
        );
      }
      acInst.instanceMatrix.needsUpdate = true;
    }

    const binIdx = pairedBinIndexById.get(footprint.instanceId);
    if (binIdx !== undefined) {
      const a = binAnchors[binIdx];
      // ペア自販機の長辺（間口）を半幅として採用し、真横へぴったり密着
      const halfW = Math.max(footprint.width, footprint.depth) * 0.5;
      a.x = footprint.cx;
      a.z = footprint.cz;
      a.yaw = footprint.rotationY;
      a.baseY = footprint.groundY;
      a.halfMachineWidth = Math.min(1.45, Math.max(0.85, halfW));
      const pos = applyBinTransform(binIdx, a);
      binInst.instanceMatrix.needsUpdate = true;

      const colId = `living_bin_${binIdx}`;
      collisionWorld?.upsertCollider(
        colId,
        pos.wx,
        pos.wz,
        0.42,
        0.36,
        a.yaw,
        a.baseY,
        a.baseY + 0.88,
        true,
      );
      propImpactSystem?.updateInstancedPropBase(
        colId,
        pos.wx,
        a.baseY,
        pos.wz,
      );
    }
  };

  return {
    group: root,
    stats: {
      acUnitCount: AC_MOUNT_SPECS.length,
      recycleBinCount: binAnchors.length,
      parkEdgingBlockCount: edgingBlocks.length,
      drawCalls: 3,
    },
    syncAssetFootprint,
    getWettableMaterials: () => wettableMats,
    dispose: () => {
      if (collisionWorld) {
        for (const id of binColliderIds) {
          collisionWorld.removeCollider(id);
        }
      }
      binColliderIds.length = 0;
      scene.remove(root);
      for (const inst of ownedInsts) {
        inst.dispose();
      }
      for (const geo of ownedGeos) {
        geo.dispose();
      }
      for (const mat of ownedMats) {
        mat.dispose();
      }
      for (const tex of ownedTexs) {
        if (!isSharedPbrTexture(tex)) {
          tex.dispose();
        }
      }
    },
  };
}

// =============================================================================
// ジオメトリ構築ヘルパー（すべて軽量・InstancedMesh 前提）
// =============================================================================

function remapBoxFaceUvs(
  geo: THREE.BoxGeometry,
  frontRect: UvRect,
  otherRect: UvRect,
): void {
  const uv = geo.getAttribute('uv');
  if (!uv) return;
  // BoxGeometry の 6 面: 0:+X, 1:-X, 2:+Y, 3:-Y, 4:+Z(前面), 5:-Z
  for (let face = 0; face < 6; face += 1) {
    const rect = face === 4 ? frontRect : otherRect;
    const base = face * 4;
    for (let k = 0; k < 4; k += 1) {
      const idx = base + k;
      const u = uv.getX(idx);
      const v = uv.getY(idx);
      uv.setXY(
        idx,
        rect.u0 + u * (rect.u1 - rect.u0),
        rect.v0 + v * (rect.v1 - rect.v0),
      );
    }
  }
  uv.needsUpdate = true;
}

function remapUniformUvs(geo: THREE.BufferGeometry, rect: UvRect): void {
  const uv = geo.getAttribute('uv');
  if (!uv) return;
  for (let i = 0; i < uv.count; i += 1) {
    const u = uv.getX(i);
    const v = uv.getY(i);
    uv.setXY(
      i,
      rect.u0 + u * (rect.u1 - rect.u0),
      rect.v0 + v * (rect.v1 - rect.v0),
    );
  }
  uv.needsUpdate = true;
}

/**
 * エアコン室外機ジオメトリ（幅 0.78m × 高 0.66m［架台含む］× 奥行 0.30m）
 * - 本体筐体＋プラロック架台2本＋前面ファンガード枠リング＋側面配管バルブカバー
 */
function createAcOutdoorUnitGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  // 本体筐体（Y = 0.08..0.66）
  const body = new THREE.BoxGeometry(0.78, 0.58, 0.30);
  remapBoxFaceUvs(body, UV_AC_FRONT, UV_AC_SIDE);
  body.translate(0, 0.37, 0);
  parts.push(body);

  // 天板リップ（薄く突き出た雨除け上蓋）
  const topCap = new THREE.BoxGeometry(0.80, 0.025, 0.315);
  remapBoxFaceUvs(topCap, UV_AC_SIDE, UV_AC_SIDE);
  topCap.translate(0, 0.665, 0);
  parts.push(topCap);

  // プラロック架台ブロック × 2（Y = 0..0.08）
  const footL = new THREE.BoxGeometry(0.085, 0.08, 0.35);
  remapBoxFaceUvs(footL, UV_AC_SIDE, UV_AC_SIDE);
  footL.translate(-0.26, 0.04, 0.0);
  parts.push(footL);

  const footR = new THREE.BoxGeometry(0.085, 0.08, 0.35);
  remapBoxFaceUvs(footR, UV_AC_SIDE, UV_AC_SIDE);
  footR.translate(0.26, 0.04, 0.0);
  parts.push(footR);

  // 前面ファンガードの立体リング（+Z 面にわずかな奥行き感を付与）
  const fanRing = new THREE.TorusGeometry(0.205, 0.012, 6, 16);
  remapUniformUvs(fanRing, UV_AC_SIDE);
  fanRing.translate(-0.11, 0.37, 0.153);
  parts.push(fanRing);

  // 側面冷媒配管バルブカバー（+X 側下部）
  const valveBox = new THREE.BoxGeometry(0.055, 0.17, 0.11);
  remapBoxFaceUvs(valveBox, UV_AC_SIDE, UV_AC_SIDE);
  valveBox.translate(0.415, 0.22, -0.04);
  parts.push(valveBox);

  return mergeSimpleGeometries(parts, true);
}

/**
 * 日本式自販機横リサイクルボックス（幅 0.42m × 高 0.92m × 奥行 0.36m）
 * - 下部筐体＋上部フード蓋＋投入口2穴の立体ベゼルリング＋底面ベース
 */
function createRecycleBinGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  // 底面キックプレート（Y = 0..0.04）
  const plinth = new THREE.BoxGeometry(0.40, 0.04, 0.34);
  remapBoxFaceUvs(plinth, UV_BIN_SIDE, UV_BIN_SIDE);
  plinth.translate(0, 0.02, 0);
  parts.push(plinth);

  // メイン本体（Y = 0.04..0.74）
  const body = new THREE.BoxGeometry(0.42, 0.70, 0.36);
  remapBoxFaceUvs(body, UV_BIN_FRONT, UV_BIN_SIDE);
  body.translate(0, 0.39, 0);
  parts.push(body);

  // 上部雨除けフード（Y = 0.74..0.92、わずかに前傾）
  const hood = new THREE.BoxGeometry(0.435, 0.17, 0.375);
  remapBoxFaceUvs(hood, UV_BIN_SIDE, UV_BIN_SIDE);
  hood.rotateX(0.10);
  hood.translate(0, 0.82, -0.005);
  parts.push(hood);

  // 投入口 2 穴の立体縁リング（前面上部 +Z 側、左＝PET／右＝空き缶）
  const holeL = new THREE.TorusGeometry(0.052, 0.009, 6, 12);
  remapUniformUvs(holeL, UV_BIN_SIDE);
  holeL.translate(-0.095, 0.62, 0.183);
  parts.push(holeL);

  const holeR = new THREE.TorusGeometry(0.052, 0.009, 6, 12);
  remapUniformUvs(holeR, UV_BIN_SIDE);
  holeR.translate(0.095, 0.62, 0.183);
  parts.push(holeR);

  return mergeSimpleGeometries(parts, true);
}

/**
 * 公園遊歩道の低背石材見切り縁石（単位長 1.0m × 幅 0.14m × 高 0.052m、上部面取り付き）
 */
function createStoneEdgingBlockGeometry(): THREE.BufferGeometry {
  // わずかに台形断面（下幅 0.14m -> 上幅 0.116m）にしてエッジの光を綺麗に拾う
  const shape = new THREE.Shape();
  shape.moveTo(-0.07, 0.0);
  shape.lineTo(0.07, 0.0);
  shape.lineTo(0.058, 0.052);
  shape.lineTo(-0.058, 0.052);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 1.0,
    bevelEnabled: false,
    steps: 1,
  });
  // Extrude は +Z 方向へ伸びるため、+X 軸方向（-0.5..+0.5）へ回転・中央寄せ
  geo.translate(0, 0, -0.5);
  geo.rotateY(Math.PI * 0.5);
  geo.computeVertexNormals();
  return geo;
}

/**
 * さくら中央公園の芝生⇔遊歩道 直線境界（重複・中央円形広場干渉ゼロの厳密セグメント一覧）。
 * expandedWorld.ts の parkBounds / mainW=4.4 / loopW=2.8 / plazaR=8.6 に完全同期。
 */
function buildParkEdgingSegments(): Array<{
  x0: number;
  z0: number;
  x1: number;
  z1: number;
}> {
  const parkB = CITY_METRICS.parkBounds; // minX:14, maxX:96, minZ:-120, maxZ:-84
  const parkCx = (parkB.minX + parkB.maxX) * 0.5; // 55
  const parkCz = (parkB.minZ + parkB.maxZ) * 0.5; // -102
  const mainHalf = 2.2; // mainW = 4.4
  const loopHalf = 1.4; // loopW = 2.8
  const loopN = parkB.minZ + 5.5; // -114.5
  const loopS = parkB.maxZ - 5.5; // -89.5
  const loopW = parkB.minX + 7.5; // 21.5
  const loopE = parkB.maxX - 7.5; // 88.5

  // 中央円形広場 (r=8.6) とメイン遊歩道縁 (オフセット 2.2) の交点距離: sqrt(8.6^2 - 2.2^2) ≈ 8.31 -> 8.45 で余白確保
  const plazaCut = 8.45;
  const curbHalf = 0.07; // 遊歩道外縁（芝生側）へぴったり沿わせるオフセット

  const xOuterW = loopW - loopHalf - curbHalf; // 20.03
  const xInnerW = loopW + loopHalf + curbHalf; // 22.97
  const xInnerE = loopE - loopHalf - curbHalf; // 87.03
  const xOuterE = loopE + loopHalf + curbHalf; // 89.97

  const zOuterN = loopN - loopHalf - curbHalf; // -115.97
  const zInnerN = loopN + loopHalf + curbHalf; // -113.03
  const zInnerS = loopS - loopHalf - curbHalf; // -90.97
  const zOuterS = loopS + loopHalf + curbHalf; // -88.03

  const xMainW = parkCx - mainHalf - curbHalf; // 52.73
  const xMainE = parkCx + mainHalf + curbHalf; // 57.27
  const zMainN = parkCz - mainHalf - curbHalf; // -104.27
  const zMainS = parkCz + mainHalf + curbHalf; // -99.73

  const segs: Array<{ x0: number; z0: number; x1: number; z1: number }> = [
    // 1. 周遊パス外縁（芝生外周側）
    { x0: xOuterW, z0: zOuterN, x1: xMainW, z1: zOuterN },
    { x0: xMainE, z0: zOuterN, x1: xOuterE, z1: zOuterN },
    { x0: xOuterW, z0: zOuterS, x1: xMainW, z1: zOuterS },
    { x0: xMainE, z0: zOuterS, x1: xOuterE, z1: zOuterS },
    { x0: xOuterW, z0: zOuterN, x1: xOuterW, z1: zMainN },
    { x0: xOuterW, z0: zMainS, x1: xOuterW, z1: zOuterS },
    { x0: xOuterE, z0: zOuterN, x1: xOuterE, z1: zMainN },
    { x0: xOuterE, z0: zMainS, x1: xOuterE, z1: zOuterS },

    // 2. 周遊パス内縁（内側 4 芝生区画の外側）
    { x0: xInnerW, z0: zInnerN, x1: xMainW, z1: zInnerN },
    { x0: xMainE, z0: zInnerN, x1: xInnerE, z1: zInnerN },
    { x0: xInnerW, z0: zInnerS, x1: xMainW, z1: zInnerS },
    { x0: xMainE, z0: zInnerS, x1: xInnerE, z1: zInnerS },
    { x0: xInnerW, z0: zInnerN, x1: xInnerW, z1: zMainN },
    { x0: xInnerW, z0: zMainS, x1: xInnerW, z1: zInnerS },
    { x0: xInnerE, z0: zInnerN, x1: xInnerE, z1: zMainN },
    { x0: xInnerE, z0: zMainS, x1: xInnerE, z1: zInnerS },

    // 3. 東西メイン遊歩道（内側芝生区画⇔中央円形広場手前）
    { x0: xInnerW, z0: zMainN, x1: parkCx - plazaCut, z1: zMainN },
    { x0: parkCx + plazaCut, z0: zMainN, x1: xInnerE, z1: zMainN },
    { x0: xInnerW, z0: zMainS, x1: parkCx - plazaCut, z1: zMainS },
    { x0: parkCx + plazaCut, z0: zMainS, x1: xInnerE, z1: zMainS },

    // 4. 南北メイン遊歩道（内側芝生区画⇔中央円形広場手前）
    { x0: xMainW, z0: zInnerN, x1: xMainW, z1: parkCz - plazaCut },
    { x0: xMainE, z0: zInnerN, x1: xMainE, z1: parkCz - plazaCut },
    { x0: xMainW, z0: parkCz + plazaCut, x1: xMainW, z1: zInnerS },
    { x0: xMainE, z0: parkCz + plazaCut, x1: xMainE, z1: zInnerS },

    // 5. 4 方向ゲートアプローチ（周遊パス外縁⇔公園外周柵）
    { x0: parkB.minX + 0.2, z0: zMainN, x1: xOuterW, z1: zMainN },
    { x0: parkB.minX + 0.2, z0: zMainS, x1: xOuterW, z1: zMainS },
    { x0: xOuterE, z0: zMainN, x1: parkB.maxX - 0.2, z1: zMainN },
    { x0: xOuterE, z0: zMainS, x1: parkB.maxX - 0.2, z1: zMainS },
    { x0: xMainW, z0: parkB.minZ + 0.2, x1: xMainW, z1: zOuterN },
    { x0: xMainE, z0: parkB.minZ + 0.2, x1: xMainE, z1: zOuterN },
    { x0: xMainW, z0: zOuterS, x1: xMainW, z1: parkB.maxZ - 0.2 },
    { x0: xMainE, z0: zOuterS, x1: xMainE, z1: parkB.maxZ - 0.2 },
  ];

  return segs;
}

// =============================================================================
// 512x512 共有アトラス CanvasTexture（室外機＋リサイクルボックス）
// =============================================================================

function createLivingPropsAtlasTexture(aniso: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    // ベース背景
    ctx.fillStyle = '#dddad2';
    ctx.fillRect(0, 0, 512, 512);

    // -----------------------------------------------------------------------
    // 象限 1 (左上 0..256, 0..256): エアコン室外機 前面（ファン網目・ルーバー・銘板・軽度汚れ）
    // -----------------------------------------------------------------------
    const acGrad = ctx.createLinearGradient(0, 0, 0, 256);
    acGrad.addColorStop(0, '#eae7de');
    acGrad.addColorStop(0.72, '#dfdcd2');
    acGrad.addColorStop(1, '#c5c1b6'); // 下部雨跳ね汚れ
    ctx.fillStyle = acGrad;
    ctx.fillRect(0, 0, 256, 256);

    // 上部の薄い雨垂れ筋
    for (let i = 0; i < 18; i += 1) {
      const sx = 12 + ((i * 37) % 232);
      const sw = 2 + (i % 4);
      const sh = 24 + ((i * 29) % 70);
      ctx.fillStyle = 'rgba(115, 110, 98, 0.09)';
      ctx.fillRect(sx, 0, sw, sh);
    }

    // パネル継ぎ目（左ファン部 / 右電装カバー）
    ctx.strokeStyle = 'rgba(80, 78, 72, 0.45)';
    ctx.lineWidth = 2;
    ctx.strokeRect(4, 4, 248, 248);
    ctx.beginPath();
    ctx.moveTo(176, 4);
    ctx.lineTo(176, 252);
    ctx.stroke();

    // ファン円形開口（奥行きのある暗部＋プロペラ羽根シルエット）
    const fcx = 92;
    const fcy = 128;
    const fR = 72;
    const fanBg = ctx.createRadialGradient(fcx, fcy, 10, fcx, fcy, fR);
    fanBg.addColorStop(0, '#2a2e33');
    fanBg.addColorStop(0.55, '#171a1e');
    fanBg.addColorStop(1, '#0e1013');
    ctx.fillStyle = fanBg;
    ctx.beginPath();
    ctx.arc(fcx, fcy, fR, 0, Math.PI * 2);
    ctx.fill();

    // 内部3枚ファン羽根（ほのかな立体感）
    ctx.save();
    ctx.translate(fcx, fcy);
    ctx.fillStyle = 'rgba(62, 68, 76, 0.55)';
    for (let b = 0; b < 3; b += 1) {
      ctx.save();
      ctx.rotate((b * Math.PI * 2) / 3 + 0.35);
      ctx.beginPath();
      ctx.ellipse(28, 0, 32, 16, 0.25, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.fillStyle = '#393f47';
    ctx.beginPath();
    ctx.arc(0, 0, 14, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // 同心円＋放射スチール網目グリル
    ctx.strokeStyle = '#c8c5bc';
    ctx.lineWidth = 2.2;
    for (const r of [20, 34, 48, 62, 72]) {
      ctx.beginPath();
      ctx.arc(fcx, fcy, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.lineWidth = 1.8;
    for (let a = 0; a < 8; a += 1) {
      const ang = (a * Math.PI) / 4;
      ctx.beginPath();
      ctx.moveTo(fcx + Math.cos(ang) * 14, fcy + Math.sin(ang) * 14);
      ctx.lineTo(fcx + Math.cos(ang) * 73, fcy + Math.sin(ang) * 73);
      ctx.stroke();
    }
    // 水平ルーバー細線
    ctx.strokeStyle = 'rgba(195, 192, 182, 0.55)';
    ctx.lineWidth = 1.2;
    for (let y = fcy - 64; y <= fcy + 64; y += 10) {
      const dx = Math.sqrt(Math.max(0, fR * fR - (y - fcy) * (y - fcy)));
      ctx.beginPath();
      ctx.moveTo(fcx - dx, y);
      ctx.lineTo(fcx + dx, y);
      ctx.stroke();
    }

    // 右側銘板＆サービスパネルディテール
    ctx.fillStyle = '#334e6f';
    ctx.fillRect(190, 26, 48, 14);
    ctx.fillStyle = '#f2f4f7';
    ctx.font = 'bold 8px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('INVERTER', 214, 33);

    // 銀色スペック銘板＋黄色注意ステッカー
    ctx.fillStyle = '#cfd3d8';
    ctx.fillRect(192, 54, 44, 24);
    ctx.fillStyle = '#4c5259';
    ctx.fillRect(196, 59, 36, 2);
    ctx.fillRect(196, 65, 28, 2);
    ctx.fillRect(196, 71, 32, 2);

    ctx.fillStyle = '#e4be38';
    ctx.fillRect(192, 86, 22, 10);

    // 右側縦エンボス＆取っ手くぼみ
    ctx.fillStyle = 'rgba(95, 92, 84, 0.35)';
    ctx.fillRect(192, 132, 44, 5);
    ctx.fillRect(192, 144, 44, 5);
    ctx.fillRect(192, 156, 44, 5);
    ctx.fillStyle = 'rgba(65, 62, 56, 0.42)';
    ctx.fillRect(202, 198, 26, 12);

    // -----------------------------------------------------------------------
    // 象限 2 (右上 256..512, 0..256): エアコン室外機 側面・天板・背面ルーバー
    // -----------------------------------------------------------------------
    const acSideGrad = ctx.createLinearGradient(256, 0, 256, 256);
    acSideGrad.addColorStop(0, '#e3e0d6');
    acSideGrad.addColorStop(0.75, '#d6d3c8');
    acSideGrad.addColorStop(1, '#bcb8ac');
    ctx.fillStyle = acSideGrad;
    ctx.fillRect(256, 0, 256, 256);

    ctx.strokeStyle = 'rgba(80, 78, 72, 0.35)';
    ctx.lineWidth = 2;
    ctx.strokeRect(262, 6, 244, 244);

    // 側面吸気ルーバーフィン
    for (let y = 34; y <= 214; y += 12) {
      ctx.fillStyle = 'rgba(42, 44, 48, 0.48)';
      ctx.fillRect(284, y, 196, 5);
      ctx.fillStyle = 'rgba(248, 246, 240, 0.55)';
      ctx.fillRect(284, y + 5, 196, 2);
    }

    // -----------------------------------------------------------------------
    // 象限 3 (左下 0..256, 256..512): 自販機横リサイクルボックス 前面（2穴投入口＋分別表示）
    // -----------------------------------------------------------------------
    const binGrad = ctx.createLinearGradient(0, 256, 0, 512);
    binGrad.addColorStop(0, '#edf1f5');
    binGrad.addColorStop(0.78, '#dfe5eb');
    binGrad.addColorStop(1, '#c3cad1');
    ctx.fillStyle = binGrad;
    ctx.fillRect(0, 256, 256, 256);

    // 上部カラー帯（左：青 ペットボトル / 右：緑 あきかん）
    ctx.fillStyle = '#1f6fb2';
    ctx.fillRect(6, 262, 122, 74);
    ctx.fillStyle = '#228a56';
    ctx.fillRect(128, 262, 122, 74);

    // 2 穴投入口の暗い奥行き円
    for (const hx of [67, 189]) {
      const hy = 304;
      const holeGrad = ctx.createRadialGradient(hx, hy, 4, hx, hy, 25);
      holeGrad.addColorStop(0, '#0c0f12');
      holeGrad.addColorStop(0.75, '#191f25');
      holeGrad.addColorStop(1, '#323a42');
      ctx.fillStyle = holeGrad;
      ctx.beginPath();
      ctx.arc(hx, hy, 25, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#e8eef2';
      ctx.lineWidth = 3;
      ctx.stroke();
    }

    // 上部日本語ラベル
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 15px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('ペットボトル', 67, 273);
    ctx.fillText('あきかん', 189, 273);

    // 中央分別案内パネル
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(14, 348, 228, 76);
    ctx.strokeStyle = '#236ab0';
    ctx.lineWidth = 3;
    ctx.strokeRect(14, 348, 228, 76);

    // 青・緑アイコン（簡易ボトル＆缶シルエット）
    ctx.fillStyle = '#1f6fb2';
    ctx.fillRect(48, 362, 18, 34);
    ctx.fillRect(53, 355, 8, 7);
    ctx.fillStyle = '#228a56';
    ctx.fillRect(190, 366, 18, 30);

    ctx.fillStyle = '#1a2430';
    ctx.font = 'bold 17px sans-serif';
    ctx.fillText('リサイクルボックス', 128, 374);
    ctx.fillStyle = '#228a56';
    ctx.font = 'bold 13px sans-serif';
    ctx.fillText('あきかん・ペット専用', 128, 400);

    // 下部ドア継ぎ目・注意赤ライン・取っ手
    ctx.fillStyle = '#c43b30';
    ctx.fillRect(14, 434, 228, 12);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 9px sans-serif';
    ctx.fillText('もえるごみ・たばこは入れないでください', 128, 440);

    ctx.strokeStyle = 'rgba(70, 80, 92, 0.45)';
    ctx.lineWidth = 2;
    ctx.strokeRect(16, 454, 224, 50);
    ctx.fillStyle = 'rgba(75, 86, 98, 0.55)';
    ctx.fillRect(108, 464, 40, 7);

    // -----------------------------------------------------------------------
    // 象限 4 (右下 256..512, 256..512): リサイクルボックス 側面・背面・フード
    // -----------------------------------------------------------------------
    const binSideGrad = ctx.createLinearGradient(256, 256, 256, 512);
    binSideGrad.addColorStop(0, '#dde4eb');
    binSideGrad.addColorStop(0.8, '#d0d7df');
    binSideGrad.addColorStop(1, '#b6bec7');
    ctx.fillStyle = binSideGrad;
    ctx.fillRect(256, 256, 256, 256);

    // 上部アクセント帯＋縦補強リブ
    ctx.fillStyle = '#2c5c8a';
    ctx.fillRect(256, 256, 256, 28);
    ctx.strokeStyle = 'rgba(82, 92, 104, 0.32)';
    ctx.lineWidth = 3;
    for (const rx of [308, 384, 460]) {
      ctx.beginPath();
      ctx.moveTo(rx, 298);
      ctx.lineTo(rx, 494);
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = aniso;
  tex.needsUpdate = true;
  return tex;
}
