import * as THREE from 'three';
import { mergeSimpleGeometries } from './infraGeometry';
import type { SharedPbrTexturePack } from './sharedPbrTextures';

export type ParkPlaygroundKind =
  | 'basket_swing'
  | 'castle_slide'
  | 'concrete_slide'
  | 'spring_riders';

export type ParkFacilityUnitKey = ParkPlaygroundKind | 'gazebo';

export interface WorldPoint3 {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export interface ParkFacilityFootprint {
  readonly id: string;
  readonly unitKey: ParkFacilityUnitKey;
  readonly cx: number;
  readonly cz: number;
  readonly width: number;
  readonly depth: number;
  readonly height: number;
  readonly rotationY: number;
  /** 接地検証済みのワールド底面 Y (0.0m 基準) */
  readonly groundedMinY: number;
}

export interface ParkPlaygroundAnchor {
  readonly id: string;
  readonly kind: ParkPlaygroundKind;
  readonly label: string;
  /** 配置中心ワールド座標 (底面 Y = 0) */
  readonly position: WorldPoint3;
  readonly yaw: number;
  /** 実測ワールド寸法 (m) */
  readonly size: {
    readonly width: number;
    readonly height: number;
    readonly depth: number;
  };
  /** 接地確認済み底面 Y (0.0m 基準) */
  readonly groundedMinY: number;
  /** PHASE 5-F3c-2 インタラクト推奨アプローチ座標 */
  readonly interactPoint: WorldPoint3;
  readonly interactRadius: number;
  /** バスケットブランコ専用アンカー（揺れ可動ノード参照含む） */
  readonly swing?: {
    readonly pivotWorld: WorldPoint3;
    readonly seatWorld: WorldPoint3;
    readonly ropeLength: number;
    readonly swingLocalAxis: 'x' | 'z';
    readonly swingForwardDir: WorldPoint3;
    readonly swingPivot: THREE.Object3D;
  };
  /** すべり台専用アンカー（階段昇り口・踊り場・滑走開始・着地） */
  readonly slide?: {
    readonly stairStartWorld: WorldPoint3;
    readonly landingWorld: WorldPoint3;
    readonly slideStartWorld: WorldPoint3;
    readonly slideEndWorld: WorldPoint3;
  };
  /** スプリング遊具（木馬）専用アンカー */
  readonly springRiders?: ReadonlyArray<{
    readonly index: number;
    readonly seatWorld: WorldPoint3;
    readonly pivotWorld?: WorldPoint3;
    readonly facingDir: WorldPoint3;
    readonly riderPivot: THREE.Object3D | null;
  }>;
}

export interface ParkFacilityPlacementSpec {
  readonly id: string;
  readonly unitKey: ParkFacilityUnitKey;
  readonly label: string;
  readonly x: number;
  readonly z: number;
  readonly yaw: number;
  readonly uniformScale: number;
  readonly colliderShrink: number;
  /** ロード前 AO デカール・草除外用の事前実寸目安 (m、ローカル軸幅・奥行) */
  readonly initialWidth: number;
  readonly initialDepth: number;
}

/**
 * PHASE 5-F3c-1: さくら中央公園の遊具4ユニット＋東屋2基の単一配置定義。
 * - g2GlbEnhancements.ts / groundDetails.ts / vegetationSystem.ts で共有し、
 *   遊具本体・OBBコライダー・5-G4b接地影AO・芝生草除外範囲を完全同期する。
 * - 既存の遊歩道・見切り縁石・噴水・ベンチ・グローブ灯・樹木・コイン・東屋雨宿り(rainShelter)と完全非干渉。
 */
export const PARK_FACILITY_PLACEMENTS: readonly ParkFacilityPlacementSpec[] = [
  // 北西芝生象限（西遊具エリア）: バスケットブランコ ＋ お城型複合すべり台
  {
    id: 'g2_park_swing_nw',
    unitKey: 'basket_swing',
    label: 'バスケットブランコ',
    x: 30.5,
    z: -108.6,
    yaw: 0,
    uniformScale: 0.0108,
    colliderShrink: 0.88,
    initialWidth: 4.5,
    initialDepth: 2.8,
  },
  {
    id: 'g2_park_castle_nw',
    unitKey: 'castle_slide',
    label: 'お城型複合すべり台',
    x: 38.0,
    z: -108.6,
    yaw: 0,
    uniformScale: 0.0102,
    colliderShrink: 0.86,
    initialWidth: 5.0,
    initialDepth: 5.9,
  },
  // 北東芝生象限（東遊具エリア）: スプリング遊具（木馬3基）＋ 大型コンクリートすべり台
  {
    id: 'g2_park_spring_ne',
    unitKey: 'spring_riders',
    label: 'スプリング木馬（3基）',
    x: 70.2,
    z: -108.65,
    yaw: 0,
    uniformScale: 0.0108,
    colliderShrink: 0.86,
    initialWidth: 2.7,
    initialDepth: 1.5,
  },
  {
    id: 'g2_park_slider_ne',
    unitKey: 'concrete_slide',
    label: '大型コンクリートすべり台',
    x: 78.0,
    z: -108.65,
    yaw: -Math.PI / 2,
    uniformScale: 0.01,
    colliderShrink: 0.88,
    initialWidth: 4.6,
    initialDepth: 7.0,
  },
  // 南西・南東芝生象限: あずまや2基（rainShelter.ts 屋根下判定座標を完全維持）
  {
    id: 'g2_park_gazebo_sw',
    unitKey: 'gazebo',
    label: 'さくら公園あずまや（西）',
    x: 33.5,
    z: -95.2,
    yaw: 0,
    uniformScale: 0.0105,
    colliderShrink: 0.86,
    initialWidth: 6.54,
    initialDepth: 5.73,
  },
  {
    id: 'g2_park_gazebo_se',
    unitKey: 'gazebo',
    label: 'さくら公園あずまや（東）',
    x: 75.0,
    z: -95.2,
    yaw: Math.PI,
    uniformScale: 0.0105,
    colliderShrink: 0.86,
    initialWidth: 6.54,
    initialDepth: 5.73,
  },
];

export interface ParkPlaygroundBuildResult {
  readonly group: THREE.Group;
  readonly anchors: readonly ParkPlaygroundAnchor[];
  readonly footprints: readonly ParkFacilityFootprint[];
  readonly ownedGeometries: readonly THREE.BufferGeometry[];
  readonly ownedMaterials: readonly THREE.Material[];
}

export interface BuildParkPlaygroundsParams {
  readonly template: THREE.Object3D;
  readonly sharedPbr?: SharedPbrTexturePack;
  readonly registerCollider: (
    id: string,
    cx: number,
    cz: number,
    width: number,
    depth: number,
    rotationY: number,
    minY: number,
    maxY: number,
  ) => void;
  readonly onFacilityPlaced?: (footprint: ParkFacilityFootprint) => void;
}

// ---------------------------------------------------------------------------
// 内部幾何表現（GLB ワールド cm 空間での三角形・連結島データ）
// ---------------------------------------------------------------------------

interface BakedTriangle {
  readonly x0: number;
  readonly y0: number;
  readonly z0: number;
  readonly x1: number;
  readonly y1: number;
  readonly z1: number;
  readonly x2: number;
  readonly y2: number;
  readonly z2: number;
  readonly nx0: number;
  readonly ny0: number;
  readonly nz0: number;
  readonly nx1: number;
  readonly ny1: number;
  readonly nz1: number;
  readonly nx2: number;
  readonly ny2: number;
  readonly nz2: number;
  readonly u0: number;
  readonly v0: number;
  readonly u1: number;
  readonly v1: number;
  readonly u2: number;
  readonly v2: number;
}

interface IslandSummary {
  readonly sourceName: string;
  readonly material: THREE.Material | THREE.Material[];
  readonly hasUv: boolean;
  readonly tris: BakedTriangle[];
  readonly minX: number;
  readonly maxX: number;
  readonly minY: number;
  readonly maxY: number;
  readonly minZ: number;
  readonly maxZ: number;
  readonly cx: number;
  readonly cy: number;
  readonly cz: number;
}

interface UnitSourceBucket {
  readonly sourceName: string;
  readonly material: THREE.Material | THREE.Material[];
  readonly hasUv: boolean;
  readonly tris: BakedTriangle[];
  readonly islands: IslandSummary[];
}

interface CmBounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  count: number;
}

interface CmPoint {
  x: number;
  y: number;
  z: number;
}

interface BuiltUnitLocal {
  readonly container: THREE.Group;
  readonly swingPivot?: THREE.Group;
  readonly swingPivotCm?: CmPoint;
  readonly swingSeatCm?: CmPoint;
  readonly swingRopeLenCm?: number;
  readonly swingLocalAxis?: 'x' | 'z';
  readonly slideAnchorsCm?: {
    readonly stairStart: CmPoint;
    readonly landing: CmPoint;
    readonly slideStart: CmPoint;
    readonly slideEnd: CmPoint;
  };
  readonly springRiderSeatsCm?: ReadonlyArray<{
    readonly seat: CmPoint;
    readonly pivot: CmPoint;
    readonly facingLocal: CmPoint;
    readonly riderPivot: THREE.Group | null;
  }>;
  /** container へ収める前の基準原点 (centerX, minY, centerZ) in cm */
  readonly cmOrigin: CmPoint;
}

function createEmptyBounds(): CmBounds {
  return {
    minX: Infinity,
    maxX: -Infinity,
    minY: Infinity,
    maxY: -Infinity,
    minZ: Infinity,
    maxZ: -Infinity,
    count: 0,
  };
}

function expandBoundsPoint(b: CmBounds, x: number, y: number, z: number): void {
  if (x < b.minX) b.minX = x;
  if (x > b.maxX) b.maxX = x;
  if (y < b.minY) b.minY = y;
  if (y > b.maxY) b.maxY = y;
  if (z < b.minZ) b.minZ = z;
  if (z > b.maxZ) b.maxZ = z;
  b.count += 1;
}

function expandBoundsTri(b: CmBounds, t: BakedTriangle): void {
  expandBoundsPoint(b, t.x0, t.y0, t.z0);
  expandBoundsPoint(b, t.x1, t.y1, t.z1);
  expandBoundsPoint(b, t.x2, t.y2, t.z2);
}

function computeTrisBounds(tris: readonly BakedTriangle[]): CmBounds {
  const b = createEmptyBounds();
  for (let i = 0; i < tris.length; i += 1) {
    expandBoundsTri(b, tris[i]);
  }
  return b;
}

function computeBucketsBounds(
  buckets: readonly UnitSourceBucket[],
  predicate?: (b: UnitSourceBucket) => boolean,
): CmBounds {
  const b = createEmptyBounds();
  for (let i = 0; i < buckets.length; i += 1) {
    const bucket = buckets[i];
    if (predicate && !predicate(bucket)) continue;
    for (let j = 0; j < bucket.tris.length; j += 1) {
      expandBoundsTri(b, bucket.tris[j]);
    }
  }
  return b;
}

function forEachTriVertex(
  t: BakedTriangle,
  cb: (x: number, y: number, z: number) => void,
): void {
  cb(t.x0, t.y0, t.z0);
  cb(t.x1, t.y1, t.z1);
  cb(t.x2, t.y2, t.z2);
}

/**
 * GLB ワールド座標（cm 空間）の点・島中心を4つの遊具ユニットへ厳密振り分けする。
 * - 不要な孤立ランプ（X≈290, Z≈-512）および領域外の浮遊破片は null で除外。
 */
export function classifyPlaygroundPointCm(
  x: number,
  _y: number,
  z: number,
): ParkPlaygroundKind | null {
  // 0. 孤立ランプポール＆フード（X≈278..330, Z≈-552..-490）を完全除外
  if (x >= 248 && x <= 365 && z >= -580 && z <= -430) {
    return null;
  }

  // 1. ユニットC：大型コンクリートすべり台＋階段＋ジャングルジム (X≈280..740, Z≈-360..380)
  if (x >= 248 && x <= 780 && z >= -410 && z <= 420) {
    return 'concrete_slide';
  }

  // 2. ユニットA：バスケットブランコ一式（青リング＋吊りロープ＋Aフレーム支柱＆横梁）
  //    X≈-700..-270, Z≈-220..+40
  if (x >= -740 && x <= -265 && z >= -275 && z <= 100) {
    return 'basket_swing';
  }

  // 3. ユニットD：スプリング遊具（木馬3基）＋スプリング＆基礎
  //    X≈-540..-290, Z≈-510..-360
  if (x >= -600 && x <= -265 && z >= -565 && z <= -295) {
    return 'spring_riders';
  }

  // 4. ユニットB：お城型複合すべり台＋3段ステップ＋支柱＆階段手すり＋併設鉄棒/うんてい
  //    X≈-260..+220, Z≈-700..-100
  if (x >= -265 && x <= 248 && z >= -725 && z <= -70) {
    return 'castle_slide';
  }

  return null;
}

/**
 * 1つの GLB メッシュをワールド cm 空間へベイクし、0.5cm 空間溶接 Union-Find で
 * 物理的な連結島へ分解する（梁や支柱が境界で途中切断されるのを防ぐ）。
 */
function extractMeshIslandsCm(mesh: THREE.Mesh): IslandSummary[] {
  const geo = mesh.geometry;
  const posAttr = geo.getAttribute('position');
  if (!posAttr || posAttr.count < 3) return [];

  if (!geo.getAttribute('normal')) {
    geo.computeVertexNormals();
  }
  const normAttr = geo.getAttribute('normal');
  const uvAttr = geo.getAttribute('uv') ?? null;
  const indexAttr = geo.getIndex();
  const hasUv = uvAttr !== null;

  const vertCount = posAttr.count;
  const wx = new Float32Array(vertCount);
  const wy = new Float32Array(vertCount);
  const wz = new Float32Array(vertCount);
  const wnx = new Float32Array(vertCount);
  const wny = new Float32Array(vertCount);
  const wnz = new Float32Array(vertCount);

  const worldMat = mesh.matrixWorld;
  const normalMat = new THREE.Matrix3().getNormalMatrix(worldMat);
  const flipWinding = worldMat.determinant() < 0;

  const tmpV = new THREE.Vector3();
  const tmpN = new THREE.Vector3();

  for (let i = 0; i < vertCount; i += 1) {
    tmpV.fromBufferAttribute(posAttr, i).applyMatrix4(worldMat);
    wx[i] = tmpV.x;
    wy[i] = tmpV.y;
    wz[i] = tmpV.z;

    if (normAttr) {
      tmpN.fromBufferAttribute(normAttr, i).applyMatrix3(normalMat).normalize();
      wnx[i] = tmpN.x;
      wny[i] = tmpN.y;
      wnz[i] = tmpN.z;
    } else {
      wnx[i] = 0;
      wny[i] = 1;
      wnz[i] = 0;
    }
  }

  const triCount = indexAttr
    ? Math.floor(indexAttr.count / 3)
    : Math.floor(vertCount / 3);
  if (triCount <= 0) return [];

  // 0.5cm 空間量子化でハードエッジ分割頂点を同一ノードへ束ね、Union-Find 構築
  const weldMap = new Map<string, number>();
  const vertToWeld = new Int32Array(vertCount);
  let weldCount = 0;

  for (let i = 0; i < vertCount; i += 1) {
    const key = `${Math.round(wx[i] * 2)},${Math.round(wy[i] * 2)},${Math.round(wz[i] * 2)}`;
    let id = weldMap.get(key);
    if (id === undefined) {
      id = weldCount;
      weldCount += 1;
      weldMap.set(key, id);
    }
    vertToWeld[i] = id;
  }

  const parent = new Int32Array(weldCount);
  for (let i = 0; i < weldCount; i += 1) parent[i] = i;

  const find = (a: number): number => {
    let r = a;
    while (parent[r] !== r) r = parent[r];
    let cur = a;
    while (parent[cur] !== r) {
      const next = parent[cur];
      parent[cur] = r;
      cur = next;
    }
    return r;
  };
  const union = (a: number, b: number): void => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent[rb] = ra;
  };

  const triI0 = new Int32Array(triCount);
  const triI1 = new Int32Array(triCount);
  const triI2 = new Int32Array(triCount);

  for (let t = 0; t < triCount; t += 1) {
    const a = indexAttr ? indexAttr.getX(t * 3) : t * 3;
    const b = indexAttr ? indexAttr.getX(t * 3 + 1) : t * 3 + 1;
    const c = indexAttr ? indexAttr.getX(t * 3 + 2) : t * 3 + 2;
    const i0 = a;
    const i1 = flipWinding ? c : b;
    const i2 = flipWinding ? b : c;
    triI0[t] = i0;
    triI1[t] = i1;
    triI2[t] = i2;

    const wa = vertToWeld[i0];
    const wb = vertToWeld[i1];
    const wc = vertToWeld[i2];
    union(wa, wb);
    union(wa, wc);
  }

  const islandTris = new Map<number, BakedTriangle[]>();
  for (let t = 0; t < triCount; t += 1) {
    const i0 = triI0[t];
    const i1 = triI1[t];
    const i2 = triI2[t];
    const rootId = find(vertToWeld[i0]);
    let list = islandTris.get(rootId);
    if (!list) {
      list = [];
      islandTris.set(rootId, list);
    }
    list.push({
      x0: wx[i0],
      y0: wy[i0],
      z0: wz[i0],
      x1: wx[i1],
      y1: wy[i1],
      z1: wz[i1],
      x2: wx[i2],
      y2: wy[i2],
      z2: wz[i2],
      nx0: wnx[i0],
      ny0: wny[i0],
      nz0: wnz[i0],
      nx1: wnx[i1],
      ny1: wny[i1],
      nz1: wnz[i1],
      nx2: wnx[i2],
      ny2: wny[i2],
      nz2: wnz[i2],
      u0: uvAttr ? uvAttr.getX(i0) : 0,
      v0: uvAttr ? uvAttr.getY(i0) : 0,
      u1: uvAttr ? uvAttr.getX(i1) : 0,
      v1: uvAttr ? uvAttr.getY(i1) : 0,
      u2: uvAttr ? uvAttr.getX(i2) : 0,
      v2: uvAttr ? uvAttr.getY(i2) : 0,
    });
  }

  const out: IslandSummary[] = [];
  for (const tris of islandTris.values()) {
    const b = computeTrisBounds(tris);
    if (b.count === 0) continue;
    out.push({
      sourceName: mesh.name,
      material: mesh.material,
      hasUv,
      tris,
      minX: b.minX,
      maxX: b.maxX,
      minY: b.minY,
      maxY: b.maxY,
      minZ: b.minZ,
      maxZ: b.maxZ,
      cx: (b.minX + b.maxX) * 0.5,
      cy: (b.minY + b.maxY) * 0.5,
      cz: (b.minZ + b.maxZ) * 0.5,
    });
  }
  return out;
}

function buildGeometryFromTris(
  tris: readonly BakedTriangle[],
  hasUv: boolean,
  offsetX: number,
  offsetY: number,
  offsetZ: number,
): THREE.BufferGeometry {
  const vertCount = tris.length * 3;
  const positions = new Float32Array(vertCount * 3);
  const normals = new Float32Array(vertCount * 3);
  const uvs = hasUv ? new Float32Array(vertCount * 2) : null;

  for (let i = 0; i < tris.length; i += 1) {
    const t = tris[i];
    const p = i * 9;
    positions[p] = t.x0 - offsetX;
    positions[p + 1] = t.y0 - offsetY;
    positions[p + 2] = t.z0 - offsetZ;
    positions[p + 3] = t.x1 - offsetX;
    positions[p + 4] = t.y1 - offsetY;
    positions[p + 5] = t.z1 - offsetZ;
    positions[p + 6] = t.x2 - offsetX;
    positions[p + 7] = t.y2 - offsetY;
    positions[p + 8] = t.z2 - offsetZ;

    normals[p] = t.nx0;
    normals[p + 1] = t.ny0;
    normals[p + 2] = t.nz0;
    normals[p + 3] = t.nx1;
    normals[p + 4] = t.ny1;
    normals[p + 5] = t.nz1;
    normals[p + 6] = t.nx2;
    normals[p + 7] = t.ny2;
    normals[p + 8] = t.nz2;

    if (uvs) {
      const u = i * 6;
      uvs[u] = t.u0;
      uvs[u + 1] = t.v0;
      uvs[u + 2] = t.u1;
      uvs[u + 3] = t.v1;
      uvs[u + 4] = t.u2;
      uvs[u + 5] = t.v2;
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  if (uvs) {
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  }
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

function makeTranslatedBoxCm(
  minX: number,
  maxX: number,
  minY: number,
  maxY: number,
  minZ: number,
  maxZ: number,
  origin: CmPoint,
): THREE.BufferGeometry | null {
  const sx = maxX - minX;
  const sy = maxY - minY;
  const sz = maxZ - minZ;
  if (sx <= 0.5 || sy <= 0.5 || sz <= 0.5) return null;
  const geo = new THREE.BoxGeometry(sx, sy, sz);
  geo.translate(
    (minX + maxX) * 0.5 - origin.x,
    (minY + maxY) * 0.5 - origin.y,
    (minZ + maxZ) * 0.5 - origin.z,
  );
  return geo;
}

function makeCylinderBetweenCm(
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  radiusCm: number,
  origin: CmPoint,
  radialSegments = 10,
): THREE.BufferGeometry | null {
  const dx = bx - ax;
  const dy = by - ay;
  const dz = bz - az;
  const len = Math.hypot(dx, dy, dz);
  if (len < 0.5) return null;

  const geo = new THREE.CylinderGeometry(
    radiusCm,
    radiusCm,
    len,
    radialSegments,
    1,
  );
  const dir = new THREE.Vector3(dx, dy, dz).normalize();
  const quat = new THREE.Quaternion().setFromUnitVectors(
    new THREE.Vector3(0, 1, 0),
    dir,
  );
  const mat = new THREE.Matrix4().compose(
    new THREE.Vector3(
      (ax + bx) * 0.5 - origin.x,
      (ay + by) * 0.5 - origin.y,
      (az + bz) * 0.5 - origin.z,
    ),
    quat,
    new THREE.Vector3(1, 1, 1),
  );
  geo.applyMatrix4(mat);
  return geo;
}

/**
 * 4象限の支柱底面を検査し、基準地面 unitMinY から浮いている脚の直下へ接地フーチングを補完する。
 */
function appendFloatingLegFootings(
  buckets: readonly UnitSourceBucket[],
  sourceFilter: (name: string) => boolean,
  unitMinY: number,
  centerX: number,
  centerZ: number,
  origin: CmPoint,
  radiusCm: number,
  outParts: THREE.BufferGeometry[],
): void {
  const quadMinY = [Infinity, Infinity, Infinity, Infinity];
  const quadPosX = [0, 0, 0, 0];
  const quadPosZ = [0, 0, 0, 0];

  for (let i = 0; i < buckets.length; i += 1) {
    const bucket = buckets[i];
    if (!sourceFilter(bucket.sourceName)) continue;
    for (let j = 0; j < bucket.tris.length; j += 1) {
      forEachTriVertex(bucket.tris[j], (x, y, z) => {
        const q = (x >= centerX ? 1 : 0) + (z >= centerZ ? 2 : 0);
        if (y < quadMinY[q]) {
          quadMinY[q] = y;
          quadPosX[q] = x;
          quadPosZ[q] = z;
        }
      });
    }
  }

  for (let q = 0; q < 4; q += 1) {
    const qy = quadMinY[q];
    if (!Number.isFinite(qy)) continue;
    const floatGap = qy - unitMinY;
    if (floatGap > 2.2 && floatGap < 65) {
      const post = makeCylinderBetweenCm(
        quadPosX[q],
        unitMinY,
        quadPosZ[q],
        quadPosX[q],
        qy + 4.5,
        quadPosZ[q],
        radiusCm,
        origin,
        10,
      );
      if (post) outParts.push(post);
    }
  }
}

/**
 * 各ユニット内で孤立して宙浮きしている微小破片（triCount < 80 かつ地面コアから遠距離＆高浮遊）を除外する。
 */
function pruneStrayFloatingFragments(buckets: UnitSourceBucket[]): void {
  // 接地している主要島の XZ 範囲を算出
  const coreBounds = createEmptyBounds();
  for (const bucket of buckets) {
    for (const isl of bucket.islands) {
      if (isl.tris.length >= 60 || isl.minY < 60) {
        expandBoundsPoint(coreBounds, isl.minX, isl.minY, isl.minZ);
        expandBoundsPoint(coreBounds, isl.maxX, isl.maxY, isl.maxZ);
      }
    }
  }
  if (coreBounds.count === 0) return;

  for (const bucket of buckets) {
    const keptIslands: IslandSummary[] = [];
    const keptTris: BakedTriangle[] = [];
    for (const isl of bucket.islands) {
      const dx = Math.max(coreBounds.minX - isl.maxX, isl.minX - coreBounds.maxX, 0);
      const dz = Math.max(coreBounds.minZ - isl.maxZ, isl.minZ - coreBounds.maxZ, 0);
      const horizDist = Math.hypot(dx, dz);
      const isStrayDebris =
        isl.tris.length < 80 &&
        isl.minY > coreBounds.minY + 55 &&
        horizDist > 110;
      if (isStrayDebris) continue;
      keptIslands.push(isl);
      for (let k = 0; k < isl.tris.length; k += 1) {
        keptTris.push(isl.tris[k]);
      }
    }
    bucket.islands.length = 0;
    bucket.islands.push(...keptIslands);
    bucket.tris.length = 0;
    bucket.tris.push(...keptTris);
  }
}

// ---------------------------------------------------------------------------
// 4遊具ユニット別の再統合・構造補修ビルダー
// ---------------------------------------------------------------------------

function buildBasketSwingUnit(
  buckets: readonly UnitSourceBucket[],
  metalRepairMat: THREE.MeshStandardMaterial,
  ownedGeometries: THREE.BufferGeometry[],
): BuiltUnitLocal | null {
  const staticBuckets = buckets.filter((b) => b.sourceName.startsWith('slider_2_'));
  const swingBuckets = buckets.filter((b) => b.sourceName.startsWith('swing_D_'));
  const allBounds = computeBucketsBounds(buckets);
  if (allBounds.count === 0) return null;

  const frameBounds = computeBucketsBounds(staticBuckets);
  const baseBounds = frameBounds.count > 0 ? frameBounds : allBounds;
  const unitMinY = baseBounds.minY;
  const cmOrigin: CmPoint = {
    x: (allBounds.minX + allBounds.maxX) * 0.5,
    y: unitMinY,
    z: (allBounds.minZ + allBounds.maxZ) * 0.5,
  };

  const container = new THREE.Group();
  container.name = 'BasketSwingLocal';

  // 1. 静的 Aフレーム＆コンクリート基礎を配置
  for (const bucket of staticBuckets) {
    if (bucket.tris.length === 0) continue;
    const geo = buildGeometryFromTris(
      bucket.tris,
      bucket.hasUv,
      cmOrigin.x,
      cmOrigin.y,
      cmOrigin.z,
    );
    ownedGeometries.push(geo);
    const mesh = new THREE.Mesh(geo, bucket.material);
    mesh.name = `basket_static_${bucket.sourceName}`;
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    container.add(mesh);
  }

  // 2. 横梁（Aフレーム頂部）と吊りロープ頂部・座面（青リング）を実測
  const barBounds = createEmptyBounds();
  if (frameBounds.count > 0) {
    const topThresholdY = frameBounds.maxY - 24;
    for (const bucket of staticBuckets) {
      if (!bucket.sourceName.includes('gray')) continue;
      for (const tri of bucket.tris) {
        forEachTriVertex(tri, (x, y, z) => {
          if (y >= topThresholdY) expandBoundsPoint(barBounds, x, y, z);
        });
      }
    }
  }
  const effBar = barBounds.count > 0 ? barBounds : baseBounds;
  const barCenterX = (effBar.minX + effBar.maxX) * 0.5;
  const barCenterY =
    barBounds.count > 0 ? (effBar.minY + effBar.maxY) * 0.5 : baseBounds.maxY - 6;
  const barCenterZ = (effBar.minZ + effBar.maxZ) * 0.5;
  const barAlongX = effBar.maxX - effBar.minX >= effBar.maxZ - effBar.minZ;

  const seatBucket = swingBuckets.find((b) => b.sourceName.includes('_B_'));
  const ropeBucket = swingBuckets.find((b) => b.sourceName.includes('metal'));
  const seatBounds =
    seatBucket && seatBucket.tris.length > 0
      ? computeTrisBounds(seatBucket.tris)
      : computeBucketsBounds(swingBuckets);
  const ropeBounds =
    ropeBucket && ropeBucket.tris.length > 0
      ? computeTrisBounds(ropeBucket.tris)
      : seatBounds;

  const seatCenterX =
    seatBounds.count > 0 ? (seatBounds.minX + seatBounds.maxX) * 0.5 : cmOrigin.x;
  const seatCenterZ =
    seatBounds.count > 0 ? (seatBounds.minZ + seatBounds.maxZ) * 0.5 : cmOrigin.z;
  const seatSurfaceY =
    seatBounds.count > 0
      ? seatBounds.minY + (seatBounds.maxY - seatBounds.minY) * 0.25
      : unitMinY + 35;

  const pivotCm: CmPoint = barAlongX
    ? { x: seatCenterX, y: barCenterY, z: barCenterZ }
    : { x: barCenterX, y: barCenterY, z: seatCenterZ };

  // 3. 吊りロープ左右上端の実測 & 横梁クランプ金具＋接続ハンガー補完（宙浮き・微細隙間ゼロ化）
  const staticClampParts: THREE.BufferGeometry[] = [];
  const swingHangerParts: THREE.BufferGeometry[] = [];

  if (ropeBounds.count > 0) {
    const topBandY = ropeBounds.maxY - 18;
    const leftTop = createEmptyBounds();
    const rightTop = createEmptyBounds();
    const targetBuckets = ropeBucket ? [ropeBucket] : swingBuckets;

    for (const bucket of targetBuckets) {
      for (const tri of bucket.tris) {
        forEachTriVertex(tri, (x, y, z) => {
          if (y < topBandY) return;
          const along = barAlongX ? x : z;
          const mid = barAlongX ? seatCenterX : seatCenterZ;
          if (along < mid) {
            expandBoundsPoint(leftTop, x, y, z);
          } else {
            expandBoundsPoint(rightTop, x, y, z);
          }
        });
      }
    }

    const clusters = [leftTop, rightTop].filter((c) => c.count > 0);
    for (const cluster of clusters) {
      const rx = (cluster.minX + cluster.maxX) * 0.5;
      const rz = (cluster.minZ + cluster.maxZ) * 0.5;
      const topY = cluster.maxY;

      // 横梁上の固定クランプ（静的 Aフレーム側）
      const clampX = barAlongX ? rx : barCenterX;
      const clampZ = barAlongX ? barCenterZ : rz;
      const collar = makeCylinderBetweenCm(
        barAlongX ? clampX - 8 : clampX,
        barCenterY,
        barAlongX ? clampZ : clampZ - 8,
        barAlongX ? clampX + 8 : clampX,
        barCenterY,
        barAlongX ? clampZ : clampZ + 8,
        5.5,
        cmOrigin,
        10,
      );
      if (collar) staticClampParts.push(collar);

      // 横梁ピボットからロープ上端へ確実に接続するシャックル＆吊り金具（swingPivot 側）
      const targetBottomY = Math.min(topY - 5, barCenterY - 10);
      const hanger = makeCylinderBetweenCm(
        clampX,
        barCenterY,
        clampZ,
        rx,
        targetBottomY,
        rz,
        2.6,
        pivotCm,
        8,
      );
      if (hanger) swingHangerParts.push(hanger);
    }
  }

  // Aフレーム4脚の接地チェック（浮いている脚があれば地面までフーチング補完）
  appendFloatingLegFootings(
    staticBuckets,
    () => true,
    unitMinY,
    (baseBounds.minX + baseBounds.maxX) * 0.5,
    (baseBounds.minZ + baseBounds.maxZ) * 0.5,
    cmOrigin,
    5.5,
    staticClampParts,
  );

  if (staticClampParts.length > 0) {
    const mergedStaticHardware = mergeSimpleGeometries(staticClampParts, true);
    ownedGeometries.push(mergedStaticHardware);
    const hwMesh = new THREE.Mesh(mergedStaticHardware, metalRepairMat);
    hwMesh.name = 'basket_static_clamps';
    hwMesh.castShadow = false;
    hwMesh.receiveShadow = true;
    container.add(hwMesh);
  }

  // 4. 揺れ可動グループ（swingPivot）：PHASE 5-F3c-2 で直接回転駆動可能
  const swingPivot = new THREE.Group();
  swingPivot.name = 'BasketSwingPivot';
  swingPivot.position.set(
    pivotCm.x - cmOrigin.x,
    pivotCm.y - cmOrigin.y,
    pivotCm.z - cmOrigin.z,
  );

  for (const bucket of swingBuckets) {
    if (bucket.tris.length === 0) continue;
    const geo = buildGeometryFromTris(
      bucket.tris,
      bucket.hasUv,
      pivotCm.x,
      pivotCm.y,
      pivotCm.z,
    );
    ownedGeometries.push(geo);
    const mesh = new THREE.Mesh(geo, bucket.material);
    mesh.name = `basket_swing_${bucket.sourceName}`;
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    swingPivot.add(mesh);
  }

  if (swingHangerParts.length > 0) {
    const mergedHangers = mergeSimpleGeometries(swingHangerParts, true);
    ownedGeometries.push(mergedHangers);
    const hangerMesh = new THREE.Mesh(mergedHangers, metalRepairMat);
    hangerMesh.name = 'basket_swing_shackles';
    hangerMesh.castShadow = false;
    hangerMesh.receiveShadow = true;
    swingPivot.add(hangerMesh);
  }

  container.add(swingPivot);

  const ropeLengthCm = Math.max(80, pivotCm.y - seatSurfaceY);

  return {
    container,
    swingPivot,
    swingPivotCm: pivotCm,
    swingSeatCm: { x: seatCenterX, y: seatSurfaceY, z: seatCenterZ },
    swingRopeLenCm: ropeLengthCm,
    swingLocalAxis: barAlongX ? 'x' : 'z',
    cmOrigin,
  };
}

function buildCastleSlideUnit(
  buckets: readonly UnitSourceBucket[],
  concreteRepairMat: THREE.MeshStandardMaterial,
  woodStepRepairMat: THREE.MeshStandardMaterial,
  metalRepairMat: THREE.MeshStandardMaterial,
  ownedGeometries: THREE.BufferGeometry[],
): BuiltUnitLocal | null {
  const allBounds = computeBucketsBounds(buckets);
  if (allBounds.count === 0) return null;

  const structBounds = computeBucketsBounds(buckets, (b) =>
    b.sourceName.startsWith('slider_2_'),
  );
  const unitMinY =
    structBounds.count > 0 ? Math.min(structBounds.minY, allBounds.minY) : allBounds.minY;
  const cmOrigin: CmPoint = {
    x: (allBounds.minX + allBounds.maxX) * 0.5,
    y: unitMinY,
    z: (allBounds.minZ + allBounds.maxZ) * 0.5,
  };

  const container = new THREE.Group();
  container.name = 'CastleSlideLocal';

  for (const bucket of buckets) {
    if (bucket.tris.length === 0) continue;
    const geo = buildGeometryFromTris(
      bucket.tris,
      bucket.hasUv,
      cmOrigin.x,
      cmOrigin.y,
      cmOrigin.z,
    );
    ownedGeometries.push(geo);
    const mesh = new THREE.Mesh(geo, bucket.material);
    mesh.name = `castle_${bucket.sourceName}`;
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    container.add(mesh);
  }

  // 黄色パーツ（すべり台斜路＆3段ステップ）の島を解析し、底面接地と最上段→踊り場接続を検証・補修
  const yellowBucket = buckets.find((b) => b.sourceName.includes('_Y_'));
  const stepParts: THREE.BufferGeometry[] = [];
  const baseParts: THREE.BufferGeometry[] = [];
  const metalParts: THREE.BufferGeometry[] = [];

  let stairIsland: IslandSummary | null = null;
  let chuteIsland: IslandSummary | null = null;

  if (yellowBucket) {
    // 接地近傍の黄色島（3段ステップ・滑り台出口）をチェック
    for (const isl of yellowBucket.islands) {
      if (isl.tris.length < 24) continue;
      const spanXZ = Math.max(isl.maxX - isl.minX, isl.maxZ - isl.minZ);
      const spanY = isl.maxY - isl.minY;

      // 滑り台斜路候補: 高さ変化が大きく長い島
      if (
        spanY > 70 &&
        spanXZ > 130 &&
        (!chuteIsland || isl.tris.length > chuteIsland.tris.length)
      ) {
        chuteIsland = isl;
      }

      // 3段ステップ候補: 低〜中高さで接地近傍にあるコンパクトな階段島
      if (
        isl.minY < unitMinY + 42 &&
        isl.maxY > unitMinY + 45 &&
        isl.maxY < unitMinY + 185 &&
        spanXZ < 220 &&
        isl !== chuteIsland
      ) {
        if (!stairIsland || isl.tris.length > stairIsland.tris.length) {
          stairIsland = isl;
        }
      }

      // 地面近傍の黄色島が浮いていれば底面直下へ接地台座を補完（隙間ゼロ化）
      const floatGap = isl.minY - unitMinY;
      if (floatGap > 1.5 && floatGap < 38) {
        const footBox = createEmptyBounds();
        const footBandY = isl.minY + 12;
        for (const tri of isl.tris) {
          forEachTriVertex(tri, (x, y, z) => {
            if (y <= footBandY) expandBoundsPoint(footBox, x, y, z);
          });
        }
        if (footBox.count > 0) {
          const plinth = makeTranslatedBoxCm(
            footBox.minX - 2,
            footBox.maxX + 2,
            unitMinY,
            isl.minY + 3.0,
            footBox.minZ - 2,
            footBox.maxZ + 2,
            cmOrigin,
          );
          if (plinth) baseParts.push(plinth);
        }
      }
    }
  }

  // 階段最上段と踊り場（本体デッキ）の隙間チェック＆軽量接続板補完
  const castleCore = computeBucketsBounds(
    buckets,
    (b) => b.sourceName.includes('_R_') || b.sourceName.includes('_B_'),
  );
  const deckRef = castleCore.count > 0 ? castleCore : allBounds;
  const deckCenterX = (deckRef.minX + deckRef.maxX) * 0.5;
  const deckCenterZ = (deckRef.minZ + deckRef.maxZ) * 0.5;

  let landingCm: CmPoint = {
    x: deckCenterX,
    y: unitMinY + 135,
    z: deckCenterZ,
  };
  let stairStartCm: CmPoint = {
    x: deckCenterX,
    y: unitMinY,
    z: allBounds.maxZ,
  };
  let slideStartCm: CmPoint = {
    x: deckCenterX,
    y: unitMinY + 135,
    z: deckCenterZ,
  };
  let slideEndCm: CmPoint = {
    x: deckCenterX,
    y: unitMinY,
    z: allBounds.minZ,
  };

  if (stairIsland) {
    // 階段の低い端（昇り口）と高い端（最上段）を頂点平均Yから判定
    const alongZ =
      stairIsland.maxZ - stairIsland.minZ >= stairIsland.maxX - stairIsland.minX;
    let sumLow = 0;
    let cntLow = 0;
    let sumHigh = 0;
    let cntHigh = 0;
    const midCoord = alongZ ? stairIsland.cz : stairIsland.cx;
    for (const tri of stairIsland.tris) {
      forEachTriVertex(tri, (x, y, z) => {
        const c = alongZ ? z : x;
        if (c < midCoord) {
          sumLow += y;
          cntLow += 1;
        } else {
          sumHigh += y;
          cntHigh += 1;
        }
      });
    }
    const ascendPositive =
      cntHigh > 0 && cntLow > 0 ? sumHigh / cntHigh >= sumLow / cntLow : true;

    const entryCoord = alongZ
      ? ascendPositive
        ? stairIsland.minZ
        : stairIsland.maxZ
      : ascendPositive
        ? stairIsland.minX
        : stairIsland.maxX;
    const topCoord = alongZ
      ? ascendPositive
        ? stairIsland.maxZ
        : stairIsland.minZ
      : ascendPositive
        ? stairIsland.maxX
        : stairIsland.minX;
    const dir = ascendPositive ? 1 : -1;

    stairStartCm = alongZ
      ? { x: stairIsland.cx, y: unitMinY, z: entryCoord - dir * 32 }
      : { x: entryCoord - dir * 32, y: unitMinY, z: stairIsland.cz };

    // 最上段の先にある踊り場デッキ高・端座標を実測
    const nearDeck = createEmptyBounds();
    for (const bucket of buckets) {
      for (const tri of bucket.tris) {
        forEachTriVertex(tri, (x, y, z) => {
          if (y < stairIsland!.maxY - 35 || y > stairIsland!.maxY + 45) return;
          const lateral = alongZ
            ? Math.abs(x - stairIsland!.cx)
            : Math.abs(z - stairIsland!.cz);
          const halfW =
            (alongZ
              ? stairIsland!.maxX - stairIsland!.minX
              : stairIsland!.maxZ - stairIsland!.minZ) *
              0.5 +
            20;
          if (lateral > halfW) return;
          const forward = ((alongZ ? z : x) - topCoord) * dir;
          if (forward >= 1.5 && forward <= 115) {
            expandBoundsPoint(nearDeck, x, y, z);
          }
        });
      }
    }

    if (nearDeck.count > 0) {
      const deckEdge = alongZ
        ? dir > 0
          ? nearDeck.minZ
          : nearDeck.maxZ
        : dir > 0
          ? nearDeck.minX
          : nearDeck.maxX;
      const horizGap = (deckEdge - topCoord) * dir;
      const deckSurfaceY = nearDeck.minY + (nearDeck.maxY - nearDeck.minY) * 0.55;
      const vertGap = deckSurfaceY - stairIsland.maxY;

      landingCm = alongZ
        ? { x: stairIsland.cx, y: Math.max(stairIsland.maxY, deckSurfaceY), z: deckEdge + dir * 24 }
        : { x: deckEdge + dir * 24, y: Math.max(stairIsland.maxY, deckSurfaceY), z: stairIsland.cz };

      // 水平隙間 > 2.5cm または垂直段差 > 3cm（45cm未満）なら自然な接続板を補完
      if (
        (horizGap > 2.5 && horizGap < 110) ||
        (Math.abs(vertGap) > 3.0 && Math.abs(vertGap) < 45)
      ) {
        const c0 = Math.min(topCoord - dir * 6, deckEdge + dir * 10);
        const c1 = Math.max(topCoord - dir * 6, deckEdge + dir * 10);
        const bridgeTopY = Math.max(stairIsland.maxY, deckSurfaceY);
        const bridgeBotY = Math.min(stairIsland.maxY, deckSurfaceY) - 6;

        const bridge = alongZ
          ? makeTranslatedBoxCm(
              stairIsland.minX,
              stairIsland.maxX,
              bridgeBotY,
              bridgeTopY,
              c0,
              c1,
              cmOrigin,
            )
          : makeTranslatedBoxCm(
              c0,
              c1,
              bridgeBotY,
              bridgeTopY,
              stairIsland.minZ,
              stairIsland.maxZ,
              cmOrigin,
            );
        if (bridge) stepParts.push(bridge);

        // 縦段差が大きい場合は中間ステップ1段を追加
        if (vertGap > 18 && vertGap < 45) {
          const midStepY = stairIsland.maxY + vertGap * 0.5;
          const riser = alongZ
            ? makeTranslatedBoxCm(
                stairIsland.minX,
                stairIsland.maxX,
                stairIsland.maxY - 4,
                midStepY,
                Math.min(topCoord - dir * 4, topCoord + dir * 18),
                Math.max(topCoord - dir * 4, topCoord + dir * 18),
                cmOrigin,
              )
            : makeTranslatedBoxCm(
                Math.min(topCoord - dir * 4, topCoord + dir * 18),
                Math.max(topCoord - dir * 4, topCoord + dir * 18),
                stairIsland.maxY - 4,
                midStepY,
                stairIsland.minZ,
                stairIsland.maxZ,
                cmOrigin,
              );
          if (riser) stepParts.push(riser);
        }
      }
    } else {
      landingCm = alongZ
        ? { x: stairIsland.cx, y: stairIsland.maxY, z: topCoord + dir * 20 }
        : { x: topCoord + dir * 20, y: stairIsland.maxY, z: stairIsland.cz };
    }
  }

  if (chuteIsland) {
    const alongZ =
      chuteIsland.maxZ - chuteIsland.minZ >= chuteIsland.maxX - chuteIsland.minX;
    let sumNeg = 0;
    let cntNeg = 0;
    let sumPos = 0;
    let cntPos = 0;
    const mid = alongZ ? chuteIsland.cz : chuteIsland.cx;
    for (const tri of chuteIsland.tris) {
      forEachTriVertex(tri, (x, y, z) => {
        const c = alongZ ? z : x;
        if (c < mid) {
          sumNeg += y;
          cntNeg += 1;
        } else {
          sumPos += y;
          cntPos += 1;
        }
      });
    }
    const topIsPos =
      cntPos > 0 && cntNeg > 0 ? sumPos / cntPos >= sumNeg / cntNeg : true;
    const topCoord = alongZ
      ? topIsPos
        ? chuteIsland.maxZ
        : chuteIsland.minZ
      : topIsPos
        ? chuteIsland.maxX
        : chuteIsland.minX;
    const botCoord = alongZ
      ? topIsPos
        ? chuteIsland.minZ
        : chuteIsland.maxZ
      : topIsPos
        ? chuteIsland.minX
        : chuteIsland.maxX;
    const exitDir = topIsPos ? -1 : 1;

    slideStartCm = alongZ
      ? { x: chuteIsland.cx, y: chuteIsland.maxY - 12, z: topCoord }
      : { x: topCoord, y: chuteIsland.maxY - 12, z: chuteIsland.cz };
    slideEndCm = alongZ
      ? { x: chuteIsland.cx, y: unitMinY, z: botCoord + exitDir * 35 }
      : { x: botCoord + exitDir * 35, y: unitMinY, z: chuteIsland.cz };

    if (!stairIsland) {
      landingCm = {
        x: slideStartCm.x,
        y: slideStartCm.y,
        z: slideStartCm.z,
      };
    }
  }

  // 支柱の浮きを検査して接地フーチング補完
  appendFloatingLegFootings(
    buckets,
    (name) => name.includes('slider_2_gray'),
    unitMinY,
    cmOrigin.x,
    cmOrigin.z,
    cmOrigin,
    4.5,
    metalParts,
  );

  if (baseParts.length > 0) {
    const merged = mergeSimpleGeometries(baseParts, true);
    ownedGeometries.push(merged);
    const m = new THREE.Mesh(merged, concreteRepairMat);
    m.name = 'castle_grounded_plinth';
    m.castShadow = false;
    m.receiveShadow = true;
    container.add(m);
  }
  if (stepParts.length > 0) {
    const merged = mergeSimpleGeometries(stepParts, true);
    ownedGeometries.push(merged);
    const m = new THREE.Mesh(merged, woodStepRepairMat);
    m.name = 'castle_step_bridge';
    m.castShadow = false;
    m.receiveShadow = true;
    container.add(m);
  }
  if (metalParts.length > 0) {
    const merged = mergeSimpleGeometries(metalParts, true);
    ownedGeometries.push(merged);
    const m = new THREE.Mesh(merged, metalRepairMat);
    m.name = 'castle_pillar_footings';
    m.castShadow = false;
    m.receiveShadow = true;
    container.add(m);
  }

  return {
    container,
    slideAnchorsCm: {
      stairStart: stairStartCm,
      landing: landingCm,
      slideStart: slideStartCm,
      slideEnd: slideEndCm,
    },
    cmOrigin,
  };
}

function buildConcreteSlideUnit(
  buckets: readonly UnitSourceBucket[],
  concreteRepairMat: THREE.MeshStandardMaterial,
  ownedGeometries: THREE.BufferGeometry[],
): BuiltUnitLocal | null {
  const allBounds = computeBucketsBounds(buckets);
  if (allBounds.count === 0) return null;

  const baseStructBounds = computeBucketsBounds(
    buckets,
    (b) =>
      b.sourceName === 'slider_2_concrete_0' || b.sourceName === 'slider_2_gray_0',
  );
  const unitMinY =
    baseStructBounds.count > 0 ? baseStructBounds.minY : allBounds.minY;

  const cmOrigin: CmPoint = {
    x: (allBounds.minX + allBounds.maxX) * 0.5,
    y: unitMinY,
    z: (allBounds.minZ + allBounds.maxZ) * 0.5,
  };

  const container = new THREE.Group();
  container.name = 'ConcreteSlideLocal';

  for (const bucket of buckets) {
    if (bucket.tris.length === 0) continue;
    const geo = buildGeometryFromTris(
      bucket.tris,
      bucket.hasUv,
      cmOrigin.x,
      cmOrigin.y,
      cmOrigin.z,
    );
    ownedGeometries.push(geo);
    const mesh = new THREE.Mesh(geo, bucket.material);
    mesh.name = `concrete_slide_${bucket.sourceName}`;
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    container.add(mesh);
  }

  // 階段メッシュ (slider_2_concrete.1_0) の浮き補修（minY=+10.1cm -> unitMinY=-3.1cm）＆踊り場接続補修
  const stairsBucket = buckets.find((b) =>
    b.sourceName.includes('concrete.1'),
  );
  const repairParts: THREE.BufferGeometry[] = [];

  let stairStartCm: CmPoint = {
    x: cmOrigin.x,
    y: unitMinY,
    z: allBounds.minZ - 25,
  };
  let landingCm: CmPoint = {
    x: cmOrigin.x,
    y: unitMinY + 150,
    z: cmOrigin.z,
  };
  let slideStartCm: CmPoint = {
    x: cmOrigin.x,
    y: unitMinY + 150,
    z: cmOrigin.z + 40,
  };
  let slideEndCm: CmPoint = {
    x: cmOrigin.x,
    y: unitMinY,
    z: allBounds.maxZ + 30,
  };

  if (stairsBucket && stairsBucket.tris.length > 0) {
    const sb = computeTrisBounds(stairsBucket.tris);
    const alongZ = sb.maxZ - sb.minZ >= sb.maxX - sb.minX;
    const midCoord = alongZ ? (sb.minZ + sb.maxZ) * 0.5 : (sb.minX + sb.maxX) * 0.5;
    let sumNeg = 0;
    let cntNeg = 0;
    let sumPos = 0;
    let cntPos = 0;
    for (const tri of stairsBucket.tris) {
      forEachTriVertex(tri, (x, y, z) => {
        const c = alongZ ? z : x;
        if (c < midCoord) {
          sumNeg += y;
          cntNeg += 1;
        } else {
          sumPos += y;
          cntPos += 1;
        }
      });
    }
    const ascendPos =
      cntPos > 0 && cntNeg > 0 ? sumPos / cntPos >= sumNeg / cntNeg : true;
    const dir = ascendPos ? 1 : -1;
    const lowCoord = alongZ
      ? ascendPos
        ? sb.minZ
        : sb.maxZ
      : ascendPos
        ? sb.minX
        : sb.maxX;
    const highCoord = alongZ
      ? ascendPos
        ? sb.maxZ
        : sb.minZ
      : ascendPos
        ? sb.maxX
        : sb.minX;
    const stairCx = (sb.minX + sb.maxX) * 0.5;
    const stairCz = (sb.minZ + sb.maxZ) * 0.5;

    // 1. 階段下の浮き（約13cm）を完全接地する基礎台座＋1段目アプローチステップ
    const bottomFloat = sb.minY - unitMinY;
    if (bottomFloat > 1.5 && bottomFloat < 45) {
      const plinth = makeTranslatedBoxCm(
        sb.minX,
        sb.maxX,
        unitMinY,
        sb.minY + 3.5,
        sb.minZ,
        sb.maxZ,
        cmOrigin,
      );
      if (plinth) repairParts.push(plinth);

      // 昇り口手前 28cm へ自然な1段目コンクリート踏段を追加
      const entryA = lowCoord - dir * 28;
      const entryB = lowCoord + dir * 4;
      const entryStep = alongZ
        ? makeTranslatedBoxCm(
            sb.minX,
            sb.maxX,
            unitMinY,
            sb.minY + 1.5,
            Math.min(entryA, entryB),
            Math.max(entryA, entryB),
            cmOrigin,
          )
        : makeTranslatedBoxCm(
            Math.min(entryA, entryB),
            Math.max(entryA, entryB),
            unitMinY,
            sb.minY + 1.5,
            sb.minZ,
            sb.maxZ,
            cmOrigin,
          );
      if (entryStep) repairParts.push(entryStep);
    }

    stairStartCm = alongZ
      ? { x: stairCx, y: unitMinY, z: lowCoord - dir * 45 }
      : { x: lowCoord - dir * 45, y: unitMinY, z: stairCz };

    // 2. 階段最上段から踊り場・上部デッキまでの隙間を実測し、途切れがあればコンクリート踊り場スラブで自然に接続
    const deckProbe = createEmptyBounds();
    for (const bucket of buckets) {
      if (bucket === stairsBucket) continue;
      for (const tri of bucket.tris) {
        forEachTriVertex(tri, (x, y, z) => {
          if (y < sb.maxY - 45 || y > sb.maxY + 55) return;
          const lateral = alongZ ? Math.abs(x - stairCx) : Math.abs(z - stairCz);
          const halfW = (alongZ ? sb.maxX - sb.minX : sb.maxZ - sb.minZ) * 0.5 + 32;
          if (lateral > halfW) return;
          const forward = ((alongZ ? z : x) - highCoord) * dir;
          if (forward >= 1.0 && forward <= 165) {
            expandBoundsPoint(deckProbe, x, y, z);
          }
        });
      }
    }

    let deckY = sb.maxY;
    if (deckProbe.count > 0) {
      const deckEdge = alongZ
        ? dir > 0
          ? deckProbe.minZ
          : deckProbe.maxZ
        : dir > 0
          ? deckProbe.minX
          : deckProbe.maxX;
      const gapForward = (deckEdge - highCoord) * dir;
      deckY = Math.max(sb.maxY, Math.min(sb.maxY + 35, deckProbe.minY + (deckProbe.maxY - deckProbe.minY) * 0.5));

      if (gapForward > 2.0 && gapForward < 160) {
        const spanA = highCoord - dir * 8;
        const spanB = deckEdge + dir * 16;
        const bridge = alongZ
          ? makeTranslatedBoxCm(
              sb.minX,
              sb.maxX,
              unitMinY,
              deckY,
              Math.min(spanA, spanB),
              Math.max(spanA, spanB),
              cmOrigin,
            )
          : makeTranslatedBoxCm(
              Math.min(spanA, spanB),
              Math.max(spanA, spanB),
              unitMinY,
              deckY,
              sb.minZ,
              sb.maxZ,
              cmOrigin,
            );
        if (bridge) repairParts.push(bridge);

        // 段差があれば踊り場直前に補助ステップを1段追加
        const dy = deckY - sb.maxY;
        if (dy > 16 && dy < 40) {
          const riserA = highCoord - dir * 4;
          const riserB = highCoord + dir * 22;
          const riser = alongZ
            ? makeTranslatedBoxCm(
                sb.minX,
                sb.maxX,
                sb.maxY - 6,
                sb.maxY + dy * 0.5,
                Math.min(riserA, riserB),
                Math.max(riserA, riserB),
                cmOrigin,
              )
            : makeTranslatedBoxCm(
                Math.min(riserA, riserB),
                Math.max(riserA, riserB),
                sb.maxY - 6,
                sb.maxY + dy * 0.5,
                sb.minZ,
                sb.maxZ,
                cmOrigin,
              );
          if (riser) repairParts.push(riser);
        }
      }

      landingCm = alongZ
        ? { x: stairCx, y: deckY, z: deckEdge + dir * 32 }
        : { x: deckEdge + dir * 32, y: deckY, z: stairCz };
    } else {
      landingCm = alongZ
        ? { x: stairCx, y: sb.maxY, z: highCoord + dir * 24 }
        : { x: highCoord + dir * 24, y: sb.maxY, z: stairCz };
    }

    // 滑走開始点・着地エンドをコンクリート本体＆実斜路三角形から実測推定
    const brownBucket = buckets.find((b) => b.sourceName.includes('brown'));
    const deckBox =
      brownBucket && brownBucket.tris.length > 0
        ? computeTrisBounds(brownBucket.tris)
        : allBounds;
    const deckOutEdge = alongZ
      ? dir > 0
        ? deckBox.maxZ
        : deckBox.minZ
      : dir > 0
        ? deckBox.maxX
        : deckBox.minX;

    // デッキの先へ伸びる斜路（コンクリート本体/手すり）をサンプリングして滑走レーン中心を合わせる
    const chuteProbe = createEmptyBounds();
    for (const bucket of buckets) {
      if (bucket === stairsBucket || bucket === brownBucket) continue;
      for (const tri of bucket.tris) {
        const tx = (tri.x0 + tri.x1 + tri.x2) / 3;
        const ty = (tri.y0 + tri.y1 + tri.y2) / 3;
        const tz = (tri.z0 + tri.z1 + tri.z2) / 3;
        const forward = ((alongZ ? tz : tx) - deckOutEdge) * dir;
        if (forward > 8 && ty > unitMinY + 8 && ty < deckY + 30) {
          expandBoundsPoint(chuteProbe, tx, ty, tz);
        }
      }
    }

    const chuteCenterLat =
      chuteProbe.count > 20
        ? alongZ
          ? (chuteProbe.minX + chuteProbe.maxX) * 0.5
          : (chuteProbe.minZ + chuteProbe.maxZ) * 0.5
        : alongZ
          ? (deckBox.minX + deckBox.maxX) * 0.5
          : (deckBox.minZ + deckBox.maxZ) * 0.5;
    const chuteEndCoord =
      chuteProbe.count > 20
        ? alongZ
          ? dir > 0
            ? chuteProbe.maxZ + 35
            : chuteProbe.minZ - 35
          : dir > 0
            ? chuteProbe.maxX + 35
            : chuteProbe.minX - 35
        : alongZ
          ? dir > 0
            ? allBounds.maxZ + 35
            : allBounds.minZ - 35
          : dir > 0
            ? allBounds.maxX + 35
            : allBounds.minX - 35;

    slideStartCm = alongZ
      ? {
          x: chuteCenterLat,
          y: Math.max(deckY, deckBox.maxY - 14),
          z: deckOutEdge,
        }
      : {
          x: deckOutEdge,
          y: Math.max(deckY, deckBox.maxY - 14),
          z: chuteCenterLat,
        };
    slideEndCm = alongZ
      ? {
          x: slideStartCm.x,
          y: unitMinY,
          z: chuteEndCoord,
        }
      : {
          x: chuteEndCoord,
          y: unitMinY,
          z: slideStartCm.z,
        };
  }

  if (repairParts.length > 0) {
    const merged = mergeSimpleGeometries(repairParts, true);
    ownedGeometries.push(merged);
    const repairMat =
      stairsBucket && !Array.isArray(stairsBucket.material)
        ? stairsBucket.material
        : concreteRepairMat;
    const repairMesh = new THREE.Mesh(merged, repairMat);
    repairMesh.name = 'concrete_slide_stair_repair';
    repairMesh.castShadow = false;
    repairMesh.receiveShadow = true;
    container.add(repairMesh);
  }

  return {
    container,
    slideAnchorsCm: {
      stairStart: stairStartCm,
      landing: landingCm,
      slideStart: slideStartCm,
      slideEnd: slideEndCm,
    },
    cmOrigin,
  };
}

function buildSpringRidersUnit(
  buckets: readonly UnitSourceBucket[],
  metalRepairMat: THREE.MeshStandardMaterial,
  ownedGeometries: THREE.BufferGeometry[],
): BuiltUnitLocal | null {
  const allBounds = computeBucketsBounds(buckets);
  if (allBounds.count === 0) return null;

  const baseBounds = computeBucketsBounds(
    buckets,
    (b) =>
      b.sourceName.includes('metal') ||
      b.sourceName.includes('concrete') ||
      b.sourceName.includes('gray'),
  );
  const unitMinY =
    baseBounds.count > 0 ? Math.min(baseBounds.minY, allBounds.minY) : allBounds.minY;
  const cmOrigin: CmPoint = {
    x: (allBounds.minX + allBounds.maxX) * 0.5,
    y: unitMinY,
    z: (allBounds.minZ + allBounds.maxZ) * 0.5,
  };

  const container = new THREE.Group();
  container.name = 'SpringRidersLocal';

  // 白い木馬本体島（3基）を X 順に検出し、各木馬の接地チェック＆個別可動ピボット＆座面アンカー抽出
  const whiteBucket = buckets.find((b) => b.sourceName.includes('white'));
  const horseIslands = (whiteBucket?.islands ?? [])
    .filter((isl) => isl.tris.length >= 120)
    .sort((a, b) => a.cx - b.cx);

  const baseRepairParts: THREE.BufferGeometry[] = [];
  const seats: Array<{
    seat: CmPoint;
    pivot: CmPoint;
    facingLocal: CmPoint;
    riderPivot: THREE.Group | null;
  }> = [];

  if (horseIslands.length > 0) {
    // 各木馬の個別揺れピボット（コイルスプリング中部 Y = unitMinY + 18cm、静止時の頂点位置は 0.0mm 完全一致）
    const horsePivotCms: CmPoint[] = [];
    const horsePivots: THREE.Group[] = [];

    for (let idx = 0; idx < horseIslands.length; idx += 1) {
      const horse = horseIslands[idx];
      const pivotCm: CmPoint = {
        x: horse.cx,
        y: Math.min(horse.minY, unitMinY + 18),
        z: horse.cz,
      };
      horsePivotCms.push(pivotCm);

      const pivotGroup = new THREE.Group();
      pivotGroup.name = `SpringRiderPivot_${idx}`;
      pivotGroup.position.set(
        pivotCm.x - cmOrigin.x,
        pivotCm.y - cmOrigin.y,
        pivotCm.z - cmOrigin.z,
      );
      container.add(pivotGroup);
      horsePivots.push(pivotGroup);
    }

    // 地面ベース・コンクリート基礎は静的、各木馬の上部本体（ty >= unitMinY + 14cm）は個別ピボット配下へ振り分け
    for (const bucket of buckets) {
      if (bucket.tris.length === 0) continue;
      const isAlwaysStatic =
        bucket.sourceName.includes('concrete') || bucket.sourceName.includes('gray');
      if (isAlwaysStatic) {
        const geo = buildGeometryFromTris(
          bucket.tris,
          bucket.hasUv,
          cmOrigin.x,
          cmOrigin.y,
          cmOrigin.z,
        );
        ownedGeometries.push(geo);
        const mesh = new THREE.Mesh(geo, bucket.material);
        mesh.name = `spring_riders_static_${bucket.sourceName}`;
        mesh.castShadow = false;
        mesh.receiveShadow = true;
        container.add(mesh);
        continue;
      }

      const staticTris: BakedTriangle[] = [];
      const perHorseTris: BakedTriangle[][] = horseIslands.map(() => []);

      for (let t = 0; t < bucket.tris.length; t += 1) {
        const tri = bucket.tris[t];
        const tx = (tri.x0 + tri.x1 + tri.x2) / 3;
        const ty = (tri.y0 + tri.y1 + tri.y2) / 3;
        const tz = (tri.z0 + tri.z1 + tri.z2) / 3;

        if (ty < unitMinY + 14) {
          staticTris.push(tri);
          continue;
        }

        let bestIdx = -1;
        let bestDistSq = 75 * 75;
        for (let h = 0; h < horseIslands.length; h += 1) {
          const dx = tx - horseIslands[h].cx;
          const dz = tz - horseIslands[h].cz;
          const dSq = dx * dx + dz * dz;
          if (dSq < bestDistSq) {
            bestDistSq = dSq;
            bestIdx = h;
          }
        }
        if (bestIdx >= 0) {
          perHorseTris[bestIdx].push(tri);
        } else {
          staticTris.push(tri);
        }
      }

      if (staticTris.length > 0) {
        const geo = buildGeometryFromTris(
          staticTris,
          bucket.hasUv,
          cmOrigin.x,
          cmOrigin.y,
          cmOrigin.z,
        );
        ownedGeometries.push(geo);
        const mesh = new THREE.Mesh(geo, bucket.material);
        mesh.name = `spring_riders_base_${bucket.sourceName}`;
        mesh.castShadow = false;
        mesh.receiveShadow = true;
        container.add(mesh);
      }

      for (let h = 0; h < horseIslands.length; h += 1) {
        const hTris = perHorseTris[h];
        if (hTris.length === 0) continue;
        const pCm = horsePivotCms[h];
        const geo = buildGeometryFromTris(hTris, bucket.hasUv, pCm.x, pCm.y, pCm.z);
        ownedGeometries.push(geo);
        const mesh = new THREE.Mesh(geo, bucket.material);
        mesh.name = `spring_rider_${h}_${bucket.sourceName}`;
        mesh.castShadow = false;
        mesh.receiveShadow = true;
        horsePivots[h].add(mesh);
      }
    }

    for (let idx = 0; idx < horseIslands.length; idx += 1) {
      const horse = horseIslands[idx];
      let localMinY = Infinity;
      for (const bucket of buckets) {
        for (const tri of bucket.tris) {
          forEachTriVertex(tri, (x, y, z) => {
            if (Math.abs(x - horse.cx) <= 26 && Math.abs(z - horse.cz) <= 26) {
              if (y < localMinY) localMinY = y;
            }
          });
        }
      }
      if (!Number.isFinite(localMinY)) localMinY = horse.minY;
      const floatGap = localMinY - unitMinY;
      if (floatGap > 2.5 && floatGap < 55) {
        const post = makeCylinderBetweenCm(
          horse.cx,
          unitMinY,
          horse.cz,
          horse.cx,
          localMinY + 3.5,
          horse.cz,
          5.0,
          cmOrigin,
          10,
        );
        if (post) baseRepairParts.push(post);
        const plate = makeCylinderBetweenCm(
          horse.cx,
          unitMinY,
          horse.cz,
          horse.cx,
          unitMinY + 4.0,
          horse.cz,
          14.0,
          cmOrigin,
          12,
        );
        if (plate) baseRepairParts.push(plate);
      }

      const longerZ = horse.maxZ - horse.minZ >= horse.maxX - horse.minX;
      // 頭部（最上部 20cm バンド）の重心から木馬の正面向きを自動判定
      const headBandY = horse.maxY - 20;
      let headCoordSum = 0;
      let headCoordCnt = 0;
      for (const tri of horse.tris) {
        forEachTriVertex(tri, (x, y, z) => {
          if (y >= headBandY) {
            headCoordSum += longerZ ? z : x;
            headCoordCnt += 1;
          }
        });
      }
      const centerAxis = longerZ ? horse.cz : horse.cx;
      const headDir =
        headCoordCnt > 0 && headCoordSum / headCoordCnt < centerAxis ? -1 : 1;

      // 鞍（サドル）中央ゾーンの実高さを計測し、頭部ではなく鞍面へ自然に着座させる
      const spanY = Math.max(20, horse.maxY - horse.minY);
      let saddleTopY = -Infinity;
      for (const tri of horse.tris) {
        forEachTriVertex(tri, (x, y, z) => {
          const along = ((longerZ ? z : x) - centerAxis) * headDir;
          if (along >= -28 && along <= 12) {
            if (y > saddleTopY) saddleTopY = y;
          }
        });
      }
      const clampedSaddleY = Number.isFinite(saddleTopY)
        ? Math.max(
            horse.minY + spanY * 0.36,
            Math.min(horse.maxY - spanY * 0.24, saddleTopY),
          )
        : horse.minY + spanY * 0.56;

      seats.push({
        seat: longerZ
          ? { x: horse.cx, y: clampedSaddleY, z: horse.cz - headDir * 6 }
          : { x: horse.cx - headDir * 6, y: clampedSaddleY, z: horse.cz },
        pivot: horsePivotCms[idx],
        facingLocal: longerZ
          ? { x: 0, y: 0, z: headDir }
          : { x: headDir, y: 0, z: 0 },
        riderPivot: horsePivots[idx],
      });
    }
  } else {
    for (const bucket of buckets) {
      if (bucket.tris.length === 0) continue;
      const geo = buildGeometryFromTris(
        bucket.tris,
        bucket.hasUv,
        cmOrigin.x,
        cmOrigin.y,
        cmOrigin.z,
      );
      ownedGeometries.push(geo);
      const mesh = new THREE.Mesh(geo, bucket.material);
      mesh.name = `spring_riders_${bucket.sourceName}`;
      mesh.castShadow = false;
      mesh.receiveShadow = true;
      container.add(mesh);
    }
    seats.push({
      seat: {
        x: cmOrigin.x,
        y: allBounds.maxY - 22,
        z: cmOrigin.z,
      },
      pivot: { x: cmOrigin.x, y: unitMinY + 18, z: cmOrigin.z },
      facingLocal: { x: 0, y: 0, z: 1 },
      riderPivot: null,
    });
  }

  if (baseRepairParts.length > 0) {
    const merged = mergeSimpleGeometries(baseRepairParts, true);
    ownedGeometries.push(merged);
    const m = new THREE.Mesh(merged, metalRepairMat);
    m.name = 'spring_riders_base_plates';
    m.castShadow = false;
    m.receiveShadow = true;
    container.add(m);
  }

  return {
    container,
    springRiderSeatsCm: seats,
    cmOrigin,
  };
}

function buildGazeboPivot(template: THREE.Object3D): THREE.Group | null {
  const container = new THREE.Group();
  let count = 0;
  template.traverse((obj) => {
    if (obj instanceof THREE.Mesh && obj.name.startsWith('rest_2_')) {
      const m = new THREE.Mesh(obj.geometry, obj.material);
      m.name = obj.name;
      m.castShadow = false;
      m.receiveShadow = true;
      m.applyMatrix4(obj.matrixWorld);
      container.add(m);
      count += 1;
    }
  });
  if (count === 0) return null;

  container.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(container);
  const center = new THREE.Vector3();
  box.getCenter(center);

  const pivot = new THREE.Group();
  container.position.set(-center.x, -box.min.y, -center.z);
  pivot.add(container);
  pivot.updateMatrixWorld(true);
  return pivot;
}

// ---------------------------------------------------------------------------
// メインエントリ：park_facility_asset.glb の空間領域ベース再統合＆配置
// ---------------------------------------------------------------------------

/**
 * PHASE 5-F3c-1: `park_facility_asset.glb` を元の GLB を破壊せずにランタイムで
 * 空間領域ベース再統合（ブランコ・お城すべり台・大型コンクリートすべり台・スプリング木馬・あずまや2基）し、
 * 接地補正・OBBコライダー同期・5-G4b AOデカール通知・PHASE 5-F3c-2 アンカー生成を一括実行する。
 */
export function buildParkPlaygroundFacilities(
  params: BuildParkPlaygroundsParams,
): ParkPlaygroundBuildResult {
  const { template, sharedPbr, registerCollider, onFacilityPlaced } = params;
  template.updateMatrixWorld(true);

  const root = new THREE.Group();
  root.name = 'Phase5F3c1ParkFacilities';

  const ownedGeometries: THREE.BufferGeometry[] = [];
  const ownedMaterials: THREE.Material[] = [];
  const anchors: ParkPlaygroundAnchor[] = [];
  const footprints: ParkFacilityFootprint[] = [];

  // 共有 PBR を再利用した軽量補修マテリアル（追加テクスチャ・追加 VRAM 0MB、castShadow = false）
  const metalRepairMat = new THREE.MeshStandardMaterial({
    color: 0x9aa2aa,
    metalness: 0.62,
    roughness: 0.44,
    normalMap: sharedPbr?.galvanizedMetalNormalMap ?? null,
    normalScale: new THREE.Vector2(0.55, 0.55),
    roughnessMap: sharedPbr?.galvanizedMetalRoughnessMap ?? null,
    envMapIntensity: 0.85,
  });
  const concreteRepairMat = new THREE.MeshStandardMaterial({
    color: 0xbcb8b0,
    metalness: 0.04,
    roughness: 0.88,
    normalMap: sharedPbr?.archConcreteNormalMap ?? null,
    normalScale: new THREE.Vector2(0.5, 0.5),
    roughnessMap: sharedPbr?.groundSurfaceRoughnessMap ?? null,
    envMapIntensity: 0.8,
  });
  const woodStepRepairMat = new THREE.MeshStandardMaterial({
    color: 0xd9a84e,
    metalness: 0.04,
    roughness: 0.72,
    normalMap: sharedPbr?.archConcreteNormalMap ?? null,
    normalScale: new THREE.Vector2(0.35, 0.35),
    roughnessMap: sharedPbr?.groundSurfaceRoughnessMap ?? null,
    envMapIntensity: 0.82,
  });
  ownedMaterials.push(metalRepairMat, concreteRepairMat, woodStepRepairMat);

  // 1. 遊具メッシュ（rest_2_* と孤立 Lamp_light_0 を除く全10メッシュ）を空間領域へ振り分け
  const unitBucketMaps: Record<ParkPlaygroundKind, Map<string, UnitSourceBucket>> = {
    basket_swing: new Map(),
    castle_slide: new Map(),
    concrete_slide: new Map(),
    spring_riders: new Map(),
  };

  const pushIslandToUnit = (unit: ParkPlaygroundKind, isl: IslandSummary): void => {
    const map = unitBucketMaps[unit];
    let bucket = map.get(isl.sourceName);
    if (!bucket) {
      bucket = {
        sourceName: isl.sourceName,
        material: isl.material,
        hasUv: isl.hasUv,
        tris: [],
        islands: [],
      };
      map.set(isl.sourceName, bucket);
    }
    bucket.islands.push(isl);
    for (let i = 0; i < isl.tris.length; i += 1) {
      bucket.tris.push(isl.tris[i]);
    }
  };

  template.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh) || !obj.geometry) return;
    if (obj.name.startsWith('rest_2_') || obj.name.startsWith('Lamp_light_')) {
      return;
    }

    const islands = extractMeshIslandsCm(obj);
    for (const isl of islands) {
      const spanX = isl.maxX - isl.minX;
      const spanZ = isl.maxZ - isl.minZ;

      // 通常サイズの連結島は島全体として振り分け（梁や支柱を境界で切断しない）
      if (spanX <= 560 && spanZ <= 720) {
        const unit = classifyPlaygroundPointCm(isl.cx, isl.cy, isl.cz);
        if (unit) {
          pushIslandToUnit(unit, isl);
        }
        continue;
      }

      // 安全フォールバック：複数遊具にまたがる超大型島のみ三角形重心で振り分け
      const splitByUnit: Record<ParkPlaygroundKind, BakedTriangle[]> = {
        basket_swing: [],
        castle_slide: [],
        concrete_slide: [],
        spring_riders: [],
      };
      for (const tri of isl.tris) {
        const tx = (tri.x0 + tri.x1 + tri.x2) / 3;
        const ty = (tri.y0 + tri.y1 + tri.y2) / 3;
        const tz = (tri.z0 + tri.z1 + tri.z2) / 3;
        const unit = classifyPlaygroundPointCm(tx, ty, tz);
        if (unit) {
          splitByUnit[unit].push(tri);
        }
      }
      const kinds: readonly ParkPlaygroundKind[] = [
        'basket_swing',
        'castle_slide',
        'concrete_slide',
        'spring_riders',
      ];
      for (const k of kinds) {
        const tris = splitByUnit[k];
        if (tris.length === 0) continue;
        const b = computeTrisBounds(tris);
        pushIslandToUnit(k, {
          sourceName: isl.sourceName,
          material: isl.material,
          hasUv: isl.hasUv,
          tris,
          minX: b.minX,
          maxX: b.maxX,
          minY: b.minY,
          maxY: b.maxY,
          minZ: b.minZ,
          maxZ: b.maxZ,
          cx: (b.minX + b.maxX) * 0.5,
          cy: (b.minY + b.maxY) * 0.5,
          cz: (b.minZ + b.maxZ) * 0.5,
        });
      }
    }
  });

  // 各ユニットの微小浮遊破片を除外
  const unitBuckets: Record<ParkPlaygroundKind, UnitSourceBucket[]> = {
    basket_swing: Array.from(unitBucketMaps.basket_swing.values()),
    castle_slide: Array.from(unitBucketMaps.castle_slide.values()),
    concrete_slide: Array.from(unitBucketMaps.concrete_slide.values()),
    spring_riders: Array.from(unitBucketMaps.spring_riders.values()),
  };
  pruneStrayFloatingFragments(unitBuckets.basket_swing);
  pruneStrayFloatingFragments(unitBuckets.castle_slide);
  pruneStrayFloatingFragments(unitBuckets.concrete_slide);
  pruneStrayFloatingFragments(unitBuckets.spring_riders);

  // 2. 4遊具ユニット＋あずまやテンプレートを構築
  const builtPlaygrounds: Record<ParkPlaygroundKind, BuiltUnitLocal | null> = {
    basket_swing: buildBasketSwingUnit(
      unitBuckets.basket_swing,
      metalRepairMat,
      ownedGeometries,
    ),
    castle_slide: buildCastleSlideUnit(
      unitBuckets.castle_slide,
      concreteRepairMat,
      woodStepRepairMat,
      metalRepairMat,
      ownedGeometries,
    ),
    concrete_slide: buildConcreteSlideUnit(
      unitBuckets.concrete_slide,
      concreteRepairMat,
      ownedGeometries,
    ),
    spring_riders: buildSpringRidersUnit(
      unitBuckets.spring_riders,
      metalRepairMat,
      ownedGeometries,
    ),
  };

  const gazeboPivot = buildGazeboPivot(template);

  // 3. さくら中央公園へ厳密接地配置・OBBコライダー同期・5-G4b AO同期・アンカー変換
  const tmpVec = new THREE.Vector3();

  for (const spec of PARK_FACILITY_PLACEMENTS) {
    if (spec.unitKey === 'gazebo') {
      if (!gazeboPivot) continue;
      const clone = gazeboPivot.clone(true);
      clone.scale.setScalar(spec.uniformScale);
      clone.updateMatrixWorld(true);

      const scaledBox = new THREE.Box3().setFromObject(clone);
      const scaledSize = new THREE.Vector3();
      scaledBox.getSize(scaledSize);
      if (scaledSize.y < 1e-4) continue;

      clone.position.y -= scaledBox.min.y;

      const wrapper = new THREE.Group();
      wrapper.name = spec.id;
      wrapper.position.set(spec.x, 0, spec.z);
      wrapper.rotation.y = spec.yaw;
      wrapper.add(clone);
      root.add(wrapper);
      wrapper.updateMatrixWorld(true);

      const worldBox = new THREE.Box3().setFromObject(wrapper);
      if (Math.abs(worldBox.min.y) > 1e-4) {
        clone.position.y -= worldBox.min.y;
        wrapper.updateMatrixWorld(true);
      }

      const finalW = Math.max(0.6, scaledSize.x * spec.colliderShrink);
      const finalD = Math.max(0.6, scaledSize.z * spec.colliderShrink);
      const finalH = Math.max(0.8, scaledSize.y);
      registerCollider(spec.id, spec.x, spec.z, finalW, finalD, spec.yaw, 0, finalH);

      const fp: ParkFacilityFootprint = {
        id: spec.id,
        unitKey: 'gazebo',
        cx: spec.x,
        cz: spec.z,
        width: scaledSize.x,
        depth: scaledSize.z,
        height: scaledSize.y,
        rotationY: spec.yaw,
        groundedMinY: 0,
      };
      footprints.push(fp);
      onFacilityPlaced?.(fp);
      continue;
    }

    const built = builtPlaygrounds[spec.unitKey];
    if (!built) continue;

    const unitNode = built.container;
    unitNode.scale.setScalar(spec.uniformScale);
    unitNode.updateMatrixWorld(true);

    const localScaledBox = new THREE.Box3().setFromObject(unitNode);
    const localSize = new THREE.Vector3();
    localScaledBox.getSize(localSize);
    if (localSize.y < 1e-4) continue;

    const localCenter = new THREE.Vector3();
    localScaledBox.getCenter(localCenter);

    // スケール後バウンディングの XZ 中心を (0, 0)、底面を Y = 0 へ厳密スナップ
    unitNode.position.set(-localCenter.x, -localScaledBox.min.y, -localCenter.z);

    const wrapper = new THREE.Group();
    wrapper.name = spec.id;
    wrapper.position.set(spec.x, 0, spec.z);
    wrapper.rotation.y = spec.yaw;
    wrapper.add(unitNode);
    root.add(wrapper);
    wrapper.updateMatrixWorld(true);

    const verifiedWorldBox = new THREE.Box3().setFromObject(wrapper);
    if (Math.abs(verifiedWorldBox.min.y) > 1e-4) {
      unitNode.position.y -= verifiedWorldBox.min.y;
      wrapper.updateMatrixWorld(true);
    }

    const finalW = Math.max(0.6, localSize.x * spec.colliderShrink);
    const finalD = Math.max(0.6, localSize.z * spec.colliderShrink);
    const finalH = Math.max(0.8, localSize.y);
    registerCollider(spec.id, spec.x, spec.z, finalW, finalD, spec.yaw, 0, finalH);

    const fp: ParkFacilityFootprint = {
      id: spec.id,
      unitKey: spec.unitKey,
      cx: spec.x,
      cz: spec.z,
      width: localSize.x,
      depth: localSize.z,
      height: localSize.y,
      rotationY: spec.yaw,
      groundedMinY: 0,
    };
    footprints.push(fp);
    onFacilityPlaced?.(fp);

    // cm 空間の座標を厳密なワールド座標へ変換するヘルパー
    const cmToWorld = (p: CmPoint): WorldPoint3 => {
      tmpVec.set(
        p.x - built.cmOrigin.x,
        p.y - built.cmOrigin.y,
        p.z - built.cmOrigin.z,
      );
      unitNode.localToWorld(tmpVec);
      return { x: tmpVec.x, y: tmpVec.y, z: tmpVec.z };
    };

    const localDirToWorld = (dx: number, dz: number): WorldPoint3 => {
      const cos = Math.cos(spec.yaw);
      const sin = Math.sin(spec.yaw);
      const wx = dx * cos + dz * sin;
      const wz = -dx * sin + dz * cos;
      const len = Math.hypot(wx, wz) || 1;
      return { x: wx / len, y: 0, z: wz / len };
    };

    let interactPoint: WorldPoint3 = {
      x: spec.x,
      y: 0,
      z: spec.z + localSize.z * 0.5 + 1.15,
    };
    let interactRadius = Math.max(2.6, Math.max(localSize.x, localSize.z) * 0.55 + 1.1);

    let swingAnchor: ParkPlaygroundAnchor['swing'];
    if (
      spec.unitKey === 'basket_swing' &&
      built.swingPivot &&
      built.swingPivotCm &&
      built.swingSeatCm
    ) {
      const pivotWorld = cmToWorld(built.swingPivotCm);
      const seatWorld = cmToWorld(built.swingSeatCm);
      const swingLocalAxis = built.swingLocalAxis ?? 'x';
      const swingForwardDir =
        swingLocalAxis === 'x'
          ? localDirToWorld(0, 1)
          : localDirToWorld(1, 0);
      swingAnchor = {
        pivotWorld,
        seatWorld,
        ropeLength: (built.swingRopeLenCm ?? 190) * spec.uniformScale,
        swingLocalAxis,
        swingForwardDir,
        swingPivot: built.swingPivot,
      };
      interactPoint = {
        x: seatWorld.x + swingForwardDir.x * 1.45,
        y: 0,
        z: seatWorld.z + swingForwardDir.z * 1.45,
      };
      interactRadius = 3.2;
    }

    let slideAnchor: ParkPlaygroundAnchor['slide'];
    if (
      (spec.unitKey === 'castle_slide' || spec.unitKey === 'concrete_slide') &&
      built.slideAnchorsCm
    ) {
      const stairStartWorld = cmToWorld(built.slideAnchorsCm.stairStart);
      const landingWorld = cmToWorld(built.slideAnchorsCm.landing);
      const slideStartWorld = cmToWorld(built.slideAnchorsCm.slideStart);
      const slideEndWorld = cmToWorld(built.slideAnchorsCm.slideEnd);
      slideAnchor = {
        stairStartWorld: { x: stairStartWorld.x, y: 0, z: stairStartWorld.z },
        landingWorld,
        slideStartWorld,
        slideEndWorld: { x: slideEndWorld.x, y: 0, z: slideEndWorld.z },
      };
      interactPoint = { x: stairStartWorld.x, y: 0, z: stairStartWorld.z };
      interactRadius = 3.6;
    }

    let springRidersAnchor: ParkPlaygroundAnchor['springRiders'];
    if (spec.unitKey === 'spring_riders' && built.springRiderSeatsCm) {
      springRidersAnchor = built.springRiderSeatsCm.map((entry, idx) => ({
        index: idx,
        seatWorld: cmToWorld(entry.seat),
        pivotWorld: cmToWorld(entry.pivot),
        facingDir: localDirToWorld(entry.facingLocal.x, entry.facingLocal.z),
        riderPivot: entry.riderPivot ?? wrapper,
      }));
      const midRider =
        springRidersAnchor[Math.floor(springRidersAnchor.length * 0.5)];
      if (midRider) {
        interactPoint = {
          x: midRider.seatWorld.x,
          y: 0,
          z: midRider.seatWorld.z + 1.35,
        };
      }
      interactRadius = 2.8;
    }

    anchors.push({
      id: spec.id,
      kind: spec.unitKey,
      label: spec.label,
      position: { x: spec.x, y: 0, z: spec.z },
      yaw: spec.yaw,
      size: {
        width: localSize.x,
        height: localSize.y,
        depth: localSize.z,
      },
      groundedMinY: 0,
      interactPoint,
      interactRadius,
      ...(swingAnchor ? { swing: swingAnchor } : {}),
      ...(slideAnchor ? { slide: slideAnchor } : {}),
      ...(springRidersAnchor ? { springRiders: springRidersAnchor } : {}),
    });
  }

  return {
    group: root,
    anchors,
    footprints,
    ownedGeometries,
    ownedMaterials,
  };
}
