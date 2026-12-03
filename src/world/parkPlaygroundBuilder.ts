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
  /** バスケットブランコ専用アンカー（揺れ可動ノード参照＋青いリング縁の座面＆両手把持座標含む） */
  readonly swing?: {
    readonly pivotWorld: WorldPoint3;
    readonly seatWorld: WorldPoint3;
    readonly ropeLength: number;
    readonly swingLocalAxis: 'x' | 'z';
    readonly swingForwardDir: WorldPoint3;
    readonly swingPivot: THREE.Object3D;
    /** PHASE 5-FIX5c: swingPivot ローカル空間での青いリング左右把持点（ロード時1回計測） */
    readonly leftGripLocalInPivot: WorldPoint3;
    readonly rightGripLocalInPivot: WorldPoint3;
    /** PHASE 5-FIX5c: swingPivot ローカル空間での青いリングチューブ接線方向（外側向き単位ベクトル） */
    readonly leftRopeAxisLocalInPivot: WorldPoint3;
    readonly rightRopeAxisLocalInPivot: WorldPoint3;
    /** PHASE 5-FIX5c: 明示エイリアス＆実測青いリング寸法 (m) */
    readonly leftRingGripLocalInPivot: WorldPoint3;
    readonly rightRingGripLocalInPivot: WorldPoint3;
    readonly leftRingTangentLocalInPivot: WorldPoint3;
    readonly rightRingTangentLocalInPivot: WorldPoint3;
    readonly ringCenterRadiusM: number;
    readonly ringTubeHeightM: number;
  };
  /** すべり台専用アンカー（階段昇り口・踊り場・滑走開始・着地＋実メッシュサンプリング表面キャッシュ） */
  readonly slide?: {
    readonly stairStartWorld: WorldPoint3;
    readonly landingWorld: WorldPoint3;
    readonly slideStartWorld: WorldPoint3;
    readonly slideEndWorld: WorldPoint3;
    /** PHASE 5-F3c-FIX1 / 5-FIX5b: 階段入口手前の開けた地上スペース（OBB外・すり抜け防止発動トリガー中心） */
    readonly stairTriggerWorld: WorldPoint3;
    /** PHASE 5-F3c-FIX1 / 5-FIX5b: 実階段の登り方向（水平単位ベクトル、localToWorld 実測） */
    readonly stairDirWorld: WorldPoint3;
    /** PHASE 5-F3c-FIX1: 手すり・屋根を除外した踊り場の実歩行床 Y (m) */
    readonly landingFloorY: number;
    /** PHASE 5-F3c-FIX1: 滑走口直前の踊り場立ち待機点（ここから sit_down で着座） */
    readonly slideEntryWaitWorld: WorldPoint3;
    /** PHASE 5-F3c-FIX1 / 5-FIX5b: 実滑走シュートの下り方向（水平単位ベクトル、localToWorld 実測） */
    readonly slideDirWorld: WorldPoint3;
    /** PHASE 5-F3c-FIX1: ロード時1回キャッシュした実階段踏面プロファイル（下端→踊り場） */
    readonly stairSamples: ReadonlyArray<WorldPoint3>;
    /** PHASE 5-FIX5b: 踊り場上の連続歩行ウェイポイント列（始点=landingWorld、終点=slideEntryWaitWorld） */
    readonly landingWaypoints: ReadonlyArray<WorldPoint3>;
    /** PHASE 5-F3c-FIX1: ロード時1回キャッシュした実シュート中央表面Y＆実傾斜角（滑走開始→下端） */
    readonly chuteSamples: ReadonlyArray<{
      readonly x: number;
      readonly y: number;
      readonly z: number;
      readonly slopeRad: number;
    }>;
    /** PHASE 5-FIX5b: 滑り台本体の実測 OBB（トリガー半空間＆アプローチ貫通防止判定用） */
    readonly colliderObb: {
      readonly cx: number;
      readonly cz: number;
      readonly halfW: number;
      readonly halfD: number;
      readonly yaw: number;
    };
  };
  /** スプリング遊具（木馬）専用アンカー（PHASE 5-FIX5c: 中央サドル・左右ハンドル・足置き・胴体半幅実測） */
  readonly springRiders?: ReadonlyArray<{
    readonly index: number;
    readonly seatWorld: WorldPoint3;
    readonly pivotWorld?: WorldPoint3;
    readonly facingDir: WorldPoint3;
    readonly riderPivot: THREE.Object3D | null;
    /** PHASE 5-FIX5c: riderPivot ローカル空間での左右ハンドル把持点（cm 空間・ロード時1回計測） */
    readonly leftHandleLocalInPivot: WorldPoint3;
    readonly rightHandleLocalInPivot: WorldPoint3;
    /** PHASE 5-FIX5c: riderPivot ローカル空間での左右足置き目標点（cm 空間・ロード時1回計測） */
    readonly leftFootLocalInPivot: WorldPoint3;
    readonly rightFootLocalInPivot: WorldPoint3;
    /** PHASE 5-FIX5c: サドル位置での木馬胴体実測半幅 (m) */
    readonly saddleHalfWidthM: number;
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

interface ChuteSampleCm {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly slopeRad: number;
}

interface BuiltUnitLocal {
  readonly container: THREE.Group;
  readonly swingPivot?: THREE.Group;
  readonly swingPivotCm?: CmPoint;
  readonly swingSeatCm?: CmPoint;
  readonly swingRopeLenCm?: number;
  readonly swingLocalAxis?: 'x' | 'z';
  readonly swingLeftGripCm?: CmPoint;
  readonly swingRightGripCm?: CmPoint;
  readonly swingLeftRopeAxisCm?: CmPoint;
  readonly swingRightRopeAxisCm?: CmPoint;
  readonly swingRingCenterRadiusCm?: number;
  readonly swingRingTubeHeightCm?: number;
  readonly slideAnchorsCm?: {
    readonly stairStart: CmPoint;
    readonly stairDirLocal: CmPoint;
    readonly landing: CmPoint;
    readonly landingFloorYCm: number;
    readonly slideEntryWait: CmPoint;
    readonly slideStart: CmPoint;
    readonly slideEnd: CmPoint;
    readonly slideDirLocal: CmPoint;
    readonly stairSamples: ReadonlyArray<CmPoint>;
    readonly landingWaypoints: ReadonlyArray<CmPoint>;
    readonly chuteSamples: ReadonlyArray<ChuteSampleCm>;
  };
  readonly springRiderSeatsCm?: ReadonlyArray<{
    readonly seat: CmPoint;
    readonly pivot: CmPoint;
    readonly facingLocal: CmPoint;
    readonly riderPivot: THREE.Group | null;
    readonly leftHandle: CmPoint;
    readonly rightHandle: CmPoint;
    readonly leftFoot: CmPoint;
    readonly rightFoot: CmPoint;
    readonly saddleHalfWidthCm: number;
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
// PHASE 5-F3c-FIX1 / 5-FIX5c: ロード時1回のみ実行する実メッシュ表面・リング縁把持サンプリング群
// （毎フレームのレイキャスト・ヒープ確保を一切行わず、実ジオメトリ基準値をキャッシュ）
// ---------------------------------------------------------------------------

interface TriFaceInfo {
  nx: number;
  ny: number;
  nz: number;
  area: number;
  cx: number;
  cy: number;
  cz: number;
}

function computeTriFaceInfo(tri: BakedTriangle): TriFaceInfo | null {
  const e1x = tri.x1 - tri.x0;
  const e1y = tri.y1 - tri.y0;
  const e1z = tri.z1 - tri.z0;
  const e2x = tri.x2 - tri.x0;
  const e2y = tri.y2 - tri.y0;
  const e2z = tri.z2 - tri.z0;
  const cxN = e1y * e2z - e1z * e2y;
  const cyN = e1z * e2x - e1x * e2z;
  const czN = e1x * e2y - e1y * e2x;
  const len = Math.hypot(cxN, cyN, czN);
  const area = len * 0.5;
  if (area < 0.2 || len < 1e-6) return null;
  return {
    nx: cxN / len,
    ny: cyN / len,
    nz: czN / len,
    area,
    cx: (tri.x0 + tri.x1 + tri.x2) / 3,
    cy: (tri.y0 + tri.y1 + tri.y2) / 3,
    cz: (tri.z0 + tri.z1 + tri.z2) / 3,
  };
}

/** 2D XZ 平面上のバリセントリック座標で三角形上の厳密な Y を評価する（外部なら null） */
function evalTriYAtXZ(tri: BakedTriangle, px: number, pz: number): number | null {
  const v0x = tri.x2 - tri.x0;
  const v0z = tri.z2 - tri.z0;
  const v1x = tri.x1 - tri.x0;
  const v1z = tri.z1 - tri.z0;
  const v2x = px - tri.x0;
  const v2z = pz - tri.z0;

  const dot00 = v0x * v0x + v0z * v0z;
  const dot01 = v0x * v1x + v0z * v1z;
  const dot02 = v0x * v2x + v0z * v2z;
  const dot11 = v1x * v1x + v1z * v1z;
  const dot12 = v1x * v2x + v1z * v2z;

  const denom = dot00 * dot11 - dot01 * dot01;
  if (Math.abs(denom) < 1e-6) return null;
  const invDenom = 1 / denom;
  const u = (dot11 * dot02 - dot01 * dot12) * invDenom;
  const v = (dot00 * dot12 - dot01 * dot02) * invDenom;
  if (u < -0.002 || v < -0.002 || u + v > 1.002) return null;
  return tri.y0 + u * (tri.y2 - tri.y0) + v * (tri.y1 - tri.y0);
}

interface SwingRingAnchorsSampleCm {
  readonly seatCm: CmPoint;
  readonly leftGripCm: CmPoint;
  readonly rightGripCm: CmPoint;
  readonly leftTangentCm: CmPoint;
  readonly rightTangentCm: CmPoint;
  readonly ringCenterRadiusCm: number;
  readonly tubeHeightCm: number;
}

function clampCm(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

/**
 * PHASE 5-FIX5c: 可動バスケットブランコの青いリング実メッシュ（swing_D_B_0）から、
 * ロード時1回のみ以下を正確に計測する:
 * - リング中心半径・チューブ断面高さ
 * - 揺れの進行方向側の前縁（フロント弧）着座座標（お尻が浮かず沈まず、両脚を前外方へ出せる位置）
 * - 太もも／腰のすぐ左右（ワールド ±0.26〜0.34m、目標 ±0.29m）にある青いリングチューブ実上面座標と接線方向
 */
function sampleBasketSwingRingAnchorsCm(
  ringTris: readonly BakedTriangle[],
  barAlongX: boolean,
  uniformScale: number,
  fallbackBounds: CmBounds,
): SwingRingAnchorsSampleCm {
  // プレイヤー正面方向（揺れの進行方向）と左手側方向
  // Three.js Y-up: 正面 +Z なら左は +X、正面 +X なら左は -Z
  const fwdX = barAlongX ? 0 : 1;
  const fwdZ = barAlongX ? 1 : 0;
  const leftX = barAlongX ? 1 : 0;
  const leftZ = barAlongX ? 0 : -1;

  const rb = ringTris.length > 0 ? computeTrisBounds(ringTris) : fallbackBounds;
  const ringCx = rb.count > 0 ? (rb.minX + rb.maxX) * 0.5 : 0;
  const ringCz = rb.count > 0 ? (rb.minZ + rb.maxZ) * 0.5 : 0;

  // 1. 外周リングの最大半径（外縁）を計測
  let maxR = 0;
  for (let i = 0; i < ringTris.length; i += 1) {
    forEachTriVertex(ringTris[i], (x, _y, z) => {
      const r = Math.hypot(x - ringCx, z - ringCz);
      if (r > maxR) maxR = r;
    });
  }
  if (maxR < 25) {
    maxR = Math.max(45, Math.min(rb.maxX - rb.minX, rb.maxZ - rb.minZ) * 0.5);
  }

  // 2. 外周チューブ帯（r >= maxR * 0.78）からチューブ断面高さ・上面Y・中心半径を実測
  let rimMinY = Infinity;
  let rimMaxY = -Infinity;
  let rimCount = 0;
  for (let i = 0; i < ringTris.length; i += 1) {
    forEachTriVertex(ringTris[i], (x, y, z) => {
      const r = Math.hypot(x - ringCx, z - ringCz);
      if (r >= maxR * 0.78) {
        if (y < rimMinY) rimMinY = y;
        if (y > rimMaxY) rimMaxY = y;
        rimCount += 1;
      }
    });
  }
  if (rimCount === 0) {
    rimMinY = rb.count > 0 ? rb.minY : 25;
    rimMaxY = rb.count > 0 ? rb.maxY : 37;
  }

  const tubeHeightCm = clampCm(rimMaxY - rimMinY, 4.5, 22);
  const tubeRadiusCm = clampCm(tubeHeightCm * 0.5, 2.5, 10.5);
  const ringCenterRadiusCm = Math.max(maxR * 0.55, maxR - tubeRadiusCm);

  // 指定 (px, pz) 直上の実メッシュ上面 Y をバリセントリック評価（複数近傍オフセットで最大面を拾う）
  const sampleTopSurfaceYAt = (px: number, pz: number, fallbackY: number): number => {
    let bestY = -Infinity;
    for (let i = 0; i < ringTris.length; i += 1) {
      const t = ringTris[i];
      const tMinX = Math.min(t.x0, t.x1, t.x2);
      const tMaxX = Math.max(t.x0, t.x1, t.x2);
      const tMinZ = Math.min(t.z0, t.z1, t.z2);
      const tMaxZ = Math.max(t.z0, t.z1, t.z2);
      if (px < tMinX - 0.5 || px > tMaxX + 0.5 || pz < tMinZ - 0.5 || pz > tMaxZ + 0.5) {
        continue;
      }
      const hy = evalTriYAtXZ(t, px, pz);
      if (hy !== null && hy > bestY) {
        bestY = hy;
      }
    }
    if (Number.isFinite(bestY)) {
      return clampCm(bestY, rimMinY + tubeHeightCm * 0.45, rimMaxY);
    }
    return fallbackY;
  };

  // 3. 前縁（+fwd 側弧）のチューブ上面・前後中心を実測し、自然な前縁着座位置を確定
  let frontFwdSum = 0;
  let frontCnt = 0;
  let frontMaxY = -Infinity;
  const innerCutR = Math.max(maxR * 0.68, ringCenterRadiusCm - tubeRadiusCm * 1.6);

  for (let i = 0; i < ringTris.length; i += 1) {
    forEachTriVertex(ringTris[i], (x, y, z) => {
      const dx = x - ringCx;
      const dz = z - ringCz;
      const r = Math.hypot(dx, dz);
      if (r < innerCutR) return;
      const lat = dx * leftX + dz * leftZ;
      const fwd = dx * fwdX + dz * fwdZ;
      if (Math.abs(lat) <= 18 && fwd > ringCenterRadiusCm * 0.5) {
        frontFwdSum += fwd;
        frontCnt += 1;
        if (y > frontMaxY) frontMaxY = y;
      }
    });
  }
  const frontTubeFwd = frontCnt > 0 ? frontFwdSum / frontCnt : ringCenterRadiusCm;
  const frontRimTopYRaw = Number.isFinite(frontMaxY) ? frontMaxY : rimMaxY;
  const frontCenterX = ringCx + fwdX * frontTubeFwd;
  const frontCenterZ = ringCz + fwdZ * frontTubeFwd;
  const frontRimTopY = sampleTopSurfaceYAt(frontCenterX, frontCenterZ, frontRimTopYRaw);

  // お尻を青いリング前縁の内側寄り（チューブ中心から内側約 3.5〜4.5cm）へ自然に腰掛けさせ、
  // 両脚が前縁チューブの上から前外方へ出てこげる位置へ配置。
  // 座面基準 Y は青いリング最頂面からチューブ断面の約半分（最大 6.0cm ≈ 6.5cm world）内側ボウルへ馴染ませ、
  // お尻が底を突き抜けず浮かず、かつ両手が無理なく青いリング上面を上から握れる高さを確保する。
  const seatInwardCm = Math.min(4.5, tubeRadiusCm * 0.65);
  const seatFwd = Math.max(0, frontTubeFwd - seatInwardCm);
  const seatNestDepthCm = clampCm(tubeHeightCm * 0.52, 3.5, 6.2);
  const seatY = Math.max(rimMinY + 1.2, frontRimTopY - seatNestDepthCm);
  const seatCm: CmPoint = {
    x: ringCx + fwdX * seatFwd,
    y: seatY,
    z: ringCz + fwdZ * seatFwd,
  };

  // 4. 左右の青いリング縁把持点（プレイヤー腰／太もも横 ±0.26〜0.34m、目標 ±0.275m）を実メッシュから計測
  const safeScale = uniformScale > 1e-4 ? uniformScale : 0.0108;
  const minLatCm = 0.26 / safeScale; // ~24.1 cm
  const maxLatCm = Math.min(0.34 / safeScale, ringCenterRadiusCm * 0.72); // ~31.5 cm
  const idealLatCm = clampCm(0.275 / safeScale, minLatCm, Math.max(minLatCm, maxLatCm));

  const sampleSideRingGrip = (sideSign: 1 | -1): { grip: CmPoint; tangent: CmPoint } => {
    const targetLat = sideSign * idealLatCm;
    const targetFwd = Math.sqrt(
      Math.max(1, ringCenterRadiusCm * ringCenterRadiusCm - idealLatCm * idealLatCm),
    );

    let sumLat = 0;
    let sumFwd = 0;
    let cnt = 0;
    let localMaxY = -Infinity;

    for (let i = 0; i < ringTris.length; i += 1) {
      forEachTriVertex(ringTris[i], (x, y, z) => {
        const dx = x - ringCx;
        const dz = z - ringCz;
        const r = Math.hypot(dx, dz);
        if (r < innerCutR) return;
        const lat = dx * leftX + dz * leftZ;
        const fwd = dx * fwdX + dz * fwdZ;
        if (fwd <= 0) return;
        if (Math.abs(lat - targetLat) <= 9.5 && Math.abs(fwd - targetFwd) <= 16) {
          sumLat += lat;
          sumFwd += fwd;
          cnt += 1;
          if (y > localMaxY) localMaxY = y;
        }
      });
    }

    const actualLat =
      cnt > 0
        ? sideSign * clampCm(Math.abs(sumLat / cnt), minLatCm, Math.max(minLatCm, maxLatCm))
        : targetLat;
    const actualFwd =
      cnt > 0
        ? sumFwd / cnt
        : Math.sqrt(
            Math.max(1, ringCenterRadiusCm * ringCenterRadiusCm - actualLat * actualLat),
          );

    const gx = ringCx + leftX * actualLat + fwdX * actualFwd;
    const gz = ringCz + leftZ * actualLat + fwdZ * actualFwd;
    const gyFallback = Number.isFinite(localMaxY) ? localMaxY : frontRimTopY;
    const gy = sampleTopSurfaceYAt(gx, gz, gyFallback);

    // リング中心から把持点への放射ベクトル (uLat, uFwd) に直交する外側向き接線ベクトル
    // 左手 (sideSign=+1): 左やや後方 (+uFwd, -|uLat|)、右手 (sideSign=-1): 右やや後方 (-uFwd, -|uLat|)
    const rLen = Math.hypot(actualLat, actualFwd) || 1;
    const uLat = actualLat / rLen;
    const uFwd = actualFwd / rLen;
    const tLat = sideSign * uFwd;
    const tFwd = -Math.abs(uLat);
    const tx = leftX * tLat + fwdX * tFwd;
    const tz = leftZ * tLat + fwdZ * tFwd;
    const tLen = Math.hypot(tx, tz) || 1;

    return {
      grip: { x: gx, y: gy, z: gz },
      tangent: { x: tx / tLen, y: 0, z: tz / tLen },
    };
  };

  const leftSample = sampleSideRingGrip(1);
  const rightSample = sampleSideRingGrip(-1);

  return {
    seatCm,
    leftGripCm: leftSample.grip,
    rightGripCm: rightSample.grip,
    leftTangentCm: leftSample.tangent,
    rightTangentCm: rightSample.tangent,
    ringCenterRadiusCm,
    tubeHeightCm,
  };
}

interface AnalyzedStairCm {
  readonly alongZ: boolean;
  readonly ascendPos: boolean;
  readonly dir: 1 | -1;
  readonly entryCoord: number;
  readonly topCoord: number;
  readonly stairCx: number;
  readonly stairCz: number;
  readonly stairTopY: number;
  readonly fittedRise: number;
  readonly r2: number;
  readonly treadArea: number;
  readonly bounds: CmBounds;
  readonly samplesCm: CmPoint[];
}

/**
 * PHASE 5-F3c-FIX1 / 5-FIX5b: 実階段メッシュから上向き踏面プロファイルを X・Z 両軸で16分割サンプリングし、
 * 面積加重平均Yの線形回帰（上昇幅×決定係数 R²）で真の昇降軸・昇り方向（昇り口→最上段）と
 * 実踏面軌跡を逆転不能に決定する（幅広3段ステップでの軸誤判定や手すり頂点による符号反転を根絶）。
 */
function analyzeStairProfileCm(
  stairTris: readonly BakedTriangle[],
  unitMinY: number,
  deckRefBounds?: CmBounds,
): AnalyzedStairCm | null {
  const sb = computeTrisBounds(stairTris);
  if (sb.count === 0) return null;

  const BIN_COUNT = 16;

  interface AxisEval {
    readonly alongZ: boolean;
    readonly cMin: number;
    readonly cMax: number;
    readonly span: number;
    readonly binMeanY: Float64Array;
    readonly binArea: Float64Array;
    readonly slope: number;
    readonly fittedRise: number;
    readonly r2: number;
    readonly score: number;
    readonly validBins: number;
    readonly totalTreadArea: number;
  }

  const evalAxis = (alongZ: boolean): AxisEval => {
    const cMin = alongZ ? sb.minZ : sb.minX;
    const cMax = alongZ ? sb.maxZ : sb.maxX;
    const span = Math.max(10, cMax - cMin);
    const binSumY = new Float64Array(BIN_COUNT);
    const binArea = new Float64Array(BIN_COUNT);

    const collect = (minNy: number, useAbs: boolean): number => {
      binSumY.fill(0);
      binArea.fill(0);
      let areaTotal = 0;
      for (let i = 0; i < stairTris.length; i += 1) {
        const tri = stairTris[i];
        const info = computeTriFaceInfo(tri);
        if (!info) continue;
        const nyVal = useAbs ? Math.abs(info.ny) : info.ny;
        if (nyVal < minNy) continue;
        const coord = alongZ ? info.cz : info.cx;
        const bIdx = Math.max(
          0,
          Math.min(BIN_COUNT - 1, Math.floor(((coord - cMin) / span) * BIN_COUNT)),
        );
        binSumY[bIdx] += info.cy * info.area;
        binArea[bIdx] += info.area;
        areaTotal += info.area;
      }
      return areaTotal;
    };

    let totalTreadArea = collect(0.65, false);
    if (totalTreadArea < 40) {
      totalTreadArea = collect(0.35, false);
    }
    if (totalTreadArea < 40) {
      totalTreadArea = collect(0.35, true);
    }

    const binMeanY = new Float64Array(BIN_COUNT).fill(NaN);
    let wSum = 0;
    let sumC = 0;
    let sumY = 0;
    let validBins = 0;

    for (let b = 0; b < BIN_COUNT; b += 1) {
      if (binArea[b] <= 1e-4) continue;
      const my = binSumY[b] / binArea[b];
      binMeanY[b] = my;
      const bc = cMin + ((b + 0.5) / BIN_COUNT) * span;
      const w = binArea[b];
      wSum += w;
      sumC += w * bc;
      sumY += w * my;
      validBins += 1;
    }

    let slope = 0;
    let r2 = 0;
    if (validBins >= 2 && wSum > 1e-4) {
      const meanC = sumC / wSum;
      const meanY = sumY / wSum;
      let covCY = 0;
      let varC = 0;
      let varY = 0;
      for (let b = 0; b < BIN_COUNT; b += 1) {
        if (!Number.isFinite(binMeanY[b])) continue;
        const bc = cMin + ((b + 0.5) / BIN_COUNT) * span;
        const w = binArea[b];
        const dc = bc - meanC;
        const dy = binMeanY[b] - meanY;
        covCY += w * dc * dy;
        varC += w * dc * dc;
        varY += w * dy * dy;
      }
      if (varC > 1e-4) {
        slope = covCY / varC;
        if (varY > 1e-4) {
          r2 = Math.max(0, Math.min(1, (covCY * covCY) / (varC * varY)));
        }
      }
    }

    const fittedRise = Math.abs(slope) * span;
    // 真の昇降軸は「高さ上昇幅」と「線形一致度 R²」の積が圧倒的に大きくなる
    const score = fittedRise * (0.25 + r2) + (validBins >= 2 ? 0 : -100);
    return {
      alongZ,
      cMin,
      cMax,
      span,
      binMeanY,
      binArea,
      slope,
      fittedRise,
      r2,
      score,
      validBins,
      totalTreadArea,
    };
  };

  const evalZ = evalAxis(true);
  const evalX = evalAxis(false);

  // 両軸ともほぼ平坦（単一踏板等）の場合のみ長手軸またはデッキ方向へフォールバック
  let chosen: AxisEval;
  if (Math.max(evalZ.fittedRise, evalX.fittedRise) < 12) {
    if (deckRefBounds && deckRefBounds.count > 0) {
      const dcx = (deckRefBounds.minX + deckRefBounds.maxX) * 0.5;
      const dcz = (deckRefBounds.minZ + deckRefBounds.maxZ) * 0.5;
      const scx = (sb.minX + sb.maxX) * 0.5;
      const scz = (sb.minZ + sb.maxZ) * 0.5;
      chosen = Math.abs(dcz - scz) >= Math.abs(dcx - scx) ? evalZ : evalX;
    } else {
      chosen = sb.maxZ - sb.minZ >= sb.maxX - sb.minX ? evalZ : evalX;
    }
  } else {
    chosen = evalZ.score >= evalX.score ? evalZ : evalX;
  }

  const { alongZ, cMin, cMax, binMeanY, slope, fittedRise, r2, totalTreadArea } = chosen;
  const stairCx = (sb.minX + sb.maxX) * 0.5;
  const stairCz = (sb.minZ + sb.maxZ) * 0.5;

  let ascendPos = slope >= 0;
  if (deckRefBounds && deckRefBounds.count > 0) {
    const deckMid = alongZ
      ? (deckRefBounds.minZ + deckRefBounds.maxZ) * 0.5
      : (deckRefBounds.minX + deckRefBounds.maxX) * 0.5;
    const stairMid = (cMin + cMax) * 0.5;
    const deckPosDir = deckMid >= stairMid;
    // 回帰の上昇幅が弱い／ノイズが多い場合はデッキ中心へ向かう側を昇り方向とする
    if (fittedRise < 18 || r2 < 0.2) {
      ascendPos = deckPosDir;
    }
  }

  const dir: 1 | -1 = ascendPos ? 1 : -1;
  const entryCoord = ascendPos ? cMin : cMax;
  const topCoord = ascendPos ? cMax : cMin;

  // 実踏面の単調増加サンプルプロファイル（下端→最上段、12点）を構築
  const rawProfile: number[] = [];
  for (let i = 0; i < BIN_COUNT; i += 1) {
    const bIdx = ascendPos ? i : BIN_COUNT - 1 - i;
    rawProfile.push(Number.isFinite(binMeanY[bIdx]) ? binMeanY[bIdx] : NaN);
  }
  // 欠損ビンを前後から線形補間
  for (let i = 0; i < BIN_COUNT; i += 1) {
    if (Number.isFinite(rawProfile[i])) continue;
    let prev = i - 1;
    while (prev >= 0 && !Number.isFinite(rawProfile[prev])) prev -= 1;
    let next = i + 1;
    while (next < BIN_COUNT && !Number.isFinite(rawProfile[next])) next += 1;
    if (prev >= 0 && next < BIN_COUNT) {
      const f = (i - prev) / (next - prev);
      rawProfile[i] = rawProfile[prev] + (rawProfile[next] - rawProfile[prev]) * f;
    } else if (prev >= 0) {
      rawProfile[i] = rawProfile[prev];
    } else if (next < BIN_COUNT) {
      rawProfile[i] = rawProfile[next];
    } else {
      rawProfile[i] = unitMinY + ((i + 0.5) / BIN_COUNT) * Math.max(20, sb.maxY - unitMinY);
    }
  }
  // 単調非減少を保証
  let runningY = Math.max(unitMinY, rawProfile[0]);
  for (let i = 0; i < BIN_COUNT; i += 1) {
    if (rawProfile[i] < runningY) rawProfile[i] = runningY;
    else runningY = rawProfile[i];
  }
  const stairTopY = Math.max(rawProfile[BIN_COUNT - 1], sb.maxY - 6);

  const SAMPLE_COUNT = 12;
  const samplesCm: CmPoint[] = [];
  for (let k = 0; k < SAMPLE_COUNT; k += 1) {
    const u = k / (SAMPLE_COUNT - 1);
    const coord = entryCoord + (topCoord - entryCoord) * u;
    const fIdx = u * (BIN_COUNT - 1);
    const i0 = Math.floor(fIdx);
    const i1 = Math.min(BIN_COUNT - 1, i0 + 1);
    const frac = fIdx - i0;
    const py =
      k === 0
        ? unitMinY
        : rawProfile[i0] + (rawProfile[i1] - rawProfile[i0]) * frac;
    samplesCm.push(
      alongZ ? { x: stairCx, y: py, z: coord } : { x: coord, y: py, z: stairCz },
    );
  }

  return {
    alongZ,
    ascendPos,
    dir,
    entryCoord,
    topCoord,
    stairCx,
    stairCz,
    stairTopY,
    fittedRise,
    r2,
    treadArea: totalTreadArea,
    bounds: sb,
    samplesCm,
  };
}

/**
 * PHASE 5-F3c-FIX1 / 5-FIX5b: 水平上向き面（ny > 0.88）の面積加重ヒストグラムから、
 * 屋根・手すり・側壁・ジャングルジム領域を除外した真の踊り場歩行床 Y (cm) を実測する。
 */
function findLandingFloorYCm(
  buckets: readonly UnitSourceBucket[],
  excludeBuckets: ReadonlySet<UnitSourceBucket>,
  centerX: number,
  centerZ: number,
  searchRadiusCm: number,
  minY: number,
  maxY: number,
  preferredBucket?: UnitSourceBucket,
  regionFilter?: (cx: number, cz: number) => boolean,
): number | null {
  const BIN_STEP = 4; // 4cm 刻み
  const rSq = searchRadiusCm * searchRadiusCm;

  const scan = (targetBuckets: readonly UnitSourceBucket[]): number | null => {
    const hist = new Map<number, { area: number; sumY: number }>();
    for (let b = 0; b < targetBuckets.length; b += 1) {
      const bucket = targetBuckets[b];
      if (excludeBuckets.has(bucket)) continue;
      for (let i = 0; i < bucket.tris.length; i += 1) {
        const info = computeTriFaceInfo(bucket.tris[i]);
        if (!info) continue;
        if (info.ny < 0.88 || info.area < 12) continue;
        if (info.cy < minY || info.cy > maxY) continue;
        if (regionFilter && !regionFilter(info.cx, info.cz)) continue;
        const dx = info.cx - centerX;
        const dz = info.cz - centerZ;
        if (dx * dx + dz * dz > rSq) continue;
        const key = Math.round(info.cy / BIN_STEP);
        const cur = hist.get(key);
        if (cur) {
          cur.area += info.area;
          cur.sumY += info.cy * info.area;
        } else {
          hist.set(key, { area: info.area, sumY: info.cy * info.area });
        }
      }
    }
    let bestArea = 0;
    let bestY: number | null = null;
    for (const [key, entry] of hist.entries()) {
      // 隣接 ±1 ビン（±4cm）の面積も合算して真の広い床スラブを優先
      const prev = hist.get(key - 1);
      const next = hist.get(key + 1);
      const totalArea = entry.area + (prev?.area ?? 0) + (next?.area ?? 0);
      if (totalArea > bestArea) {
        bestArea = totalArea;
        const totalSumY = entry.sumY + (prev?.sumY ?? 0) + (next?.sumY ?? 0);
        bestY = totalSumY / totalArea;
      }
    }
    return bestArea >= 80 ? bestY : null;
  };

  if (preferredBucket) {
    const pref = scan([preferredBucket]);
    if (pref !== null) return pref;
  }
  return scan(buckets);
}

/**
 * PHASE 5-FIX5b: 計測済みの踊り場床高さ landingFloorYCm 付近の水平床三角形（ny > 0.88）から
 * 実際に歩行可能な踊り場フットプリント範囲を算出する（屋根・支柱・手すりを除外）。
 */
function computeWalkableDeckBoundsCm(
  buckets: readonly UnitSourceBucket[],
  excludeBuckets: ReadonlySet<UnitSourceBucket>,
  centerX: number,
  centerZ: number,
  searchRadiusCm: number,
  landingFloorYCm: number,
  regionFilter?: (cx: number, cz: number) => boolean,
): CmBounds {
  const b = createEmptyBounds();
  const rSq = searchRadiusCm * searchRadiusCm;
  for (let i = 0; i < buckets.length; i += 1) {
    const bucket = buckets[i];
    if (excludeBuckets.has(bucket)) continue;
    for (let j = 0; j < bucket.tris.length; j += 1) {
      const tri = bucket.tris[j];
      const info = computeTriFaceInfo(tri);
      if (!info) continue;
      if (info.ny < 0.88 || info.area < 10) continue;
      if (Math.abs(info.cy - landingFloorYCm) > 16) continue;
      if (regionFilter && !regionFilter(info.cx, info.cz)) continue;
      const dx = info.cx - centerX;
      const dz = info.cz - centerZ;
      if (dx * dx + dz * dz > rSq) continue;
      expandBoundsTri(b, tri);
    }
  }
  return b;
}

interface AnalyzedChuteCm {
  readonly slideDirLocal: CmPoint;
  readonly slideEntryWait: CmPoint;
  readonly slideStart: CmPoint;
  readonly slideEnd: CmPoint;
  readonly chuteSamples: ChuteSampleCm[];
}

/**
 * PHASE 5-F3c-FIX1 / 5-FIX5b: 実メッシュの下り斜面三角形（0.42 <= ny <= 0.94）のみを抽出・レーン分離し、
 * 側壁・手すり・階段・対象外エリア（ジャングルジム等）を完全除外した真の滑走レーン中央の
 * 実表面 Y と実傾斜角 slopeRad を算出する。
 */
function analyzeRealSlideChutesCm(
  buckets: readonly UnitSourceBucket[],
  excludeBuckets: ReadonlySet<UnitSourceBucket>,
  unitMinY: number,
  landingFloorY: number,
  stairBounds: CmBounds | null,
  preferredBucket?: UnitSourceBucket,
  regionFilter?: (cx: number, cz: number, downX: number, downZ: number) => boolean,
  surfaceRegionFilter?: (cx: number, cz: number) => boolean,
): AnalyzedChuteCm | null {
  interface SlopedTriEntry {
    readonly tri: BakedTriangle;
    readonly info: TriFaceInfo;
    readonly minX: number;
    readonly maxX: number;
    readonly minZ: number;
    readonly maxZ: number;
    readonly downX: number;
    readonly downZ: number;
    readonly isPreferred: boolean;
  }

  const slopedEntries: SlopedTriEntry[] = [];
  const allUpwardByPref: { tri: BakedTriangle; info: TriFaceInfo; isPreferred: boolean }[] = [];

  for (let b = 0; b < buckets.length; b += 1) {
    const bucket = buckets[b];
    if (excludeBuckets.has(bucket)) continue;
    const isPreferred = preferredBucket ? bucket === preferredBucket : true;
    for (let i = 0; i < bucket.tris.length; i += 1) {
      const tri = bucket.tris[i];
      const info = computeTriFaceInfo(tri);
      if (!info) continue;
      if (info.ny < 0.35 || info.area < 3) continue;
      if (info.cy < unitMinY + 3 || info.cy > landingFloorY + 24) continue;
      if (surfaceRegionFilter && !surfaceRegionFilter(info.cx, info.cz)) continue;

      // 階段フットプリント内の三角形を除外（階段側を誤ってシュートと認識しない）
      if (
        stairBounds &&
        stairBounds.count > 0 &&
        info.cx >= stairBounds.minX - 10 &&
        info.cx <= stairBounds.maxX + 10 &&
        info.cz >= stairBounds.minZ - 10 &&
        info.cz <= stairBounds.maxZ + 10
      ) {
        continue;
      }

      allUpwardByPref.push({ tri, info, isPreferred });

      // 滑走床面の条件：傾斜角 ~20°..65°（側壁 ny<0.35 と平坦床 ny>0.95 を除外）
      if (info.ny >= 0.42 && info.ny <= 0.94 && info.cy >= unitMinY + 6) {
        const hLen = Math.hypot(info.nx, info.nz);
        if (hLen > 0.15) {
          const downX = info.nx / hLen;
          const downZ = info.nz / hLen;
          if (regionFilter && !regionFilter(info.cx, info.cz, downX, downZ)) {
            continue;
          }
          slopedEntries.push({
            tri,
            info,
            minX: Math.min(tri.x0, tri.x1, tri.x2),
            maxX: Math.max(tri.x0, tri.x1, tri.x2),
            minZ: Math.min(tri.z0, tri.z1, tri.z2),
            maxZ: Math.max(tri.z0, tri.z1, tri.z2),
            downX,
            downZ,
            isPreferred,
          });
        }
      }
    }
  }

  if (slopedEntries.length < 1) return null;

  // 下り方向が一致（cos > 0.72）かつ XZ AABB 隙間が 22cm 以内の斜面三角形を独立レーンへクラスタリング
  // （大型クワッド2枚構成のコンクリートシュートでも確実に同一レーンとして結合し、隔壁越し別レーンは分離）
  const visited = new Uint8Array(slopedEntries.length);
  const gapMaxSq = 22 * 22;

  interface ChuteLane {
    entries: SlopedTriEntry[];
    totalArea: number;
    prefArea: number;
    downX: number;
    downZ: number;
    minY: number;
    maxY: number;
    length: number;
    width: number;
    laneLatCenter: number;
    laneHalfW: number;
    sMin: number;
    sMax: number;
  }

  const lanes: ChuteLane[] = [];
  for (let i = 0; i < slopedEntries.length; i += 1) {
    if (visited[i]) continue;
    visited[i] = 1;
    const queue = [i];
    const cluster: SlopedTriEntry[] = [];
    let areaSum = 0;
    let prefArea = 0;
    let dxSum = 0;
    let dzSum = 0;

    for (let q = 0; q < queue.length; q += 1) {
      const cur = slopedEntries[queue[q]];
      cluster.push(cur);
      areaSum += cur.info.area;
      if (cur.isPreferred) prefArea += cur.info.area;
      dxSum += cur.downX * cur.info.area;
      dzSum += cur.downZ * cur.info.area;

      for (let j = 0; j < slopedEntries.length; j += 1) {
        if (visited[j]) continue;
        const cand = slopedEntries[j];
        const dirDot = cur.downX * cand.downX + cur.downZ * cand.downZ;
        if (dirDot < 0.72) continue;
        const gx = Math.max(cur.minX - cand.maxX, cand.minX - cur.maxX, 0);
        const gz = Math.max(cur.minZ - cand.maxZ, cand.minZ - cur.maxZ, 0);
        if (gx * gx + gz * gz <= gapMaxSq) {
          visited[j] = 1;
          queue.push(j);
        }
      }
    }

    const dLen = Math.hypot(dxSum, dzSum);
    if (dLen < 1e-4 || areaSum < 600) continue;
    // 主軸へ軽くスナップ（ほぼ軸平行な遊具シュートの数値ブレを防止）
    let downX = dxSum / dLen;
    let downZ = dzSum / dLen;
    if (Math.abs(downX) > 0.94) {
      downX = Math.sign(downX);
      downZ = 0;
    } else if (Math.abs(downZ) > 0.94) {
      downX = 0;
      downZ = Math.sign(downZ);
    }
    const latX = -downZ;
    const latZ = downX;

    let minY = Infinity;
    let maxY = -Infinity;
    let sMin = Infinity;
    let sMax = -Infinity;
    let latMin = Infinity;
    let latMax = -Infinity;

    for (let k = 0; k < cluster.length; k += 1) {
      const e = cluster[k];
      const t = e.tri;
      const verts: readonly [number, number, number][] = [
        [t.x0, t.y0, t.z0],
        [t.x1, t.y1, t.z1],
        [t.x2, t.y2, t.z2],
      ];
      for (let v = 0; v < 3; v += 1) {
        const [vx, vy, vz] = verts[v];
        if (vy < minY) minY = vy;
        if (vy > maxY) maxY = vy;
        const s = vx * downX + vz * downZ;
        const l = vx * latX + vz * latZ;
        if (s < sMin) sMin = s;
        if (s > sMax) sMax = s;
        if (l < latMin) latMin = l;
        if (l > latMax) latMax = l;
      }
    }

    const length = sMax - sMin;
    const width = latMax - latMin;
    const ySpan = maxY - minY;
    if (ySpan < 45 || length < 75 || width < 24) continue;

    lanes.push({
      entries: cluster,
      totalArea: areaSum,
      prefArea,
      downX,
      downZ,
      minY,
      maxY,
      length,
      width,
      laneLatCenter: (latMin + latMax) * 0.5,
      laneHalfW: width * 0.5,
      sMin,
      sMax,
    });
  }

  if (lanes.length === 0) return null;

  // 優先バケット（concrete_slide なら slider_2_gray_0）かつ最大面積（幅広シュート）を選択
  lanes.sort((a, b) => {
    const aHasPref = a.prefArea > a.totalArea * 0.4 ? 1 : 0;
    const bHasPref = b.prefArea > b.totalArea * 0.4 ? 1 : 0;
    if (aHasPref !== bHasPref) return bHasPref - aHasPref;
    return b.totalArea - a.totalArea;
  });

  const best = lanes[0];
  const dx = best.downX;
  const dz = best.downZ;
  const lx = -dz;
  const lz = dx;
  const centerLat = best.laneLatCenter;
  const centralBandHalfW = Math.max(12, best.laneHalfW * 0.62);

  // 中央60%帯の上向き実表面三角形（斜面本体＋上下端フレア/リップ）を抽出（側壁を完全除外）
  const surfaceTris: BakedTriangle[] = [];
  for (let i = 0; i < allUpwardByPref.length; i += 1) {
    const item = allUpwardByPref[i];
    const s = item.info.cx * dx + item.info.cz * dz;
    const l = item.info.cx * lx + item.info.cz * lz;
    if (
      s >= best.sMin - 24 &&
      s <= best.sMax + 24 &&
      Math.abs(l - centerLat) <= centralBandHalfW + 10 &&
      item.info.cy <= landingFloorY + 14
    ) {
      surfaceTris.push(item.tri);
    }
  }
  for (let i = 0; i < best.entries.length; i += 1) {
    surfaceTris.push(best.entries[i].tri);
  }

  // 滑走開始（上端）〜下端まで 17 ステーションで実表面 Y をバリセントリック計測
  const STATIONS = 17;
  const sStart = best.sMin + 6;
  const sEnd = best.sMax - 2;
  const sSpan = Math.max(40, sEnd - sStart);
  const lateralProbes = [0, 3, -3, 6, -6, 10, -10];

  const sampledY = new Float64Array(STATIONS);
  const hasSample = new Uint8Array(STATIONS);

  for (let k = 0; k < STATIONS; k += 1) {
    const u = k / (STATIONS - 1);
    const s = sStart + sSpan * u;
    const hits: number[] = [];

    for (let p = 0; p < lateralProbes.length; p += 1) {
      const lat = centerLat + lateralProbes[p];
      if (Math.abs(lateralProbes[p]) > centralBandHalfW) continue;
      const px = s * dx + lat * lx;
      const pz = s * dz + lat * lz;

      for (let t = 0; t < surfaceTris.length; t += 1) {
        const yHit = evalTriYAtXZ(surfaceTris[t], px, pz);
        if (yHit !== null && yHit >= unitMinY - 2 && yHit <= landingFloorY + 12) {
          hits.push(yHit);
        }
      }
      if (hits.length > 0 && p === 0) break;
    }

    if (hits.length > 0) {
      hits.sort((a, b) => a - b);
      // 複数ヒット時は中央値（二重面やわずかな継ぎ目・手すり飛び出しの影響を排除）
      sampledY[k] = hits[Math.floor(hits.length * 0.5)];
      hasSample[k] = 1;
    }
  }

  // 欠損ステーションを前後有効点から線形補間
  for (let k = 0; k < STATIONS; k += 1) {
    if (hasSample[k]) continue;
    let prev = k - 1;
    while (prev >= 0 && !hasSample[prev]) prev -= 1;
    let next = k + 1;
    while (next < STATIONS && !hasSample[next]) next += 1;
    if (prev >= 0 && next < STATIONS) {
      const f = (k - prev) / (next - prev);
      sampledY[k] = sampledY[prev] + (sampledY[next] - sampledY[prev]) * f;
    } else if (prev >= 0) {
      sampledY[k] = sampledY[prev];
    } else if (next < STATIONS) {
      sampledY[k] = sampledY[next];
    } else {
      const u = k / (STATIONS - 1);
      sampledY[k] = landingFloorY * (1 - u) + Math.max(unitMinY + 12, best.minY) * u;
    }
  }

  // 上端が下端より高いことを最終検証（万一逆転があれば補正）
  if (sampledY[0] < sampledY[STATIONS - 1]) {
    return null;
  }

  // 単調非増加を保証（滑走途中の逆段差を防止）
  for (let k = 1; k < STATIONS; k += 1) {
    if (sampledY[k] > sampledY[k - 1]) {
      sampledY[k] = sampledY[k - 1];
    }
  }

  // 3点軽量スムージング（始点・終点は実測値を厳密維持）
  const smoothY = new Float64Array(sampledY);
  for (let k = 1; k < STATIONS - 1; k += 1) {
    smoothY[k] = sampledY[k - 1] * 0.22 + sampledY[k] * 0.56 + sampledY[k + 1] * 0.22;
  }

  const rawSlopes = new Float64Array(STATIONS);
  const ds = sSpan / (STATIONS - 1);
  for (let k = 0; k < STATIONS; k += 1) {
    const iPrev = Math.max(0, k - 1);
    const iNext = Math.min(STATIONS - 1, k + 1);
    const dy = smoothY[iPrev] - smoothY[iNext];
    const distS = Math.max(1e-3, (iNext - iPrev) * ds);
    rawSlopes[k] = Math.max(0, Math.min(0.78, Math.atan2(dy, distS)));
  }

  const chuteSamples: ChuteSampleCm[] = [];
  for (let k = 0; k < STATIONS; k += 1) {
    const u = k / (STATIONS - 1);
    const s = sStart + sSpan * u;
    const px = s * dx + centerLat * lx;
    const pz = s * dz + centerLat * lz;
    const slopeSmoothed =
      k === 0
        ? rawSlopes[0] * 0.7 + rawSlopes[1] * 0.3
        : k === STATIONS - 1
          ? rawSlopes[STATIONS - 1] * 0.7 + rawSlopes[STATIONS - 2] * 0.3
          : rawSlopes[k - 1] * 0.25 + rawSlopes[k] * 0.5 + rawSlopes[k + 1] * 0.25;
    chuteSamples.push({
      x: px,
      y: smoothY[k],
      z: pz,
      slopeRad: slopeSmoothed,
    });
  }

  const first = chuteSamples[0];
  const last = chuteSamples[STATIONS - 1];
  const slideEntryWait: CmPoint = {
    x: first.x - dx * 24,
    y: landingFloorY,
    z: first.z - dz * 24,
  };

  return {
    slideDirLocal: { x: dx, y: 0, z: dz },
    slideEntryWait,
    slideStart: { x: first.x, y: first.y, z: first.z },
    slideEnd: { x: last.x, y: last.y, z: last.z },
    chuteSamples,
  };
}

/**
 * PHASE 5-FIX5b: 大型コンクリートすべり台の右幅広シュート（X∈[503,704], Z∈[-336,-85], -Z滑降）専用の実メッシュ表面サンプラー。
 * 法線向きや傾斜角が analyzeRealSlideChutesCm の厳密範囲外になった場合でも、
 * 絶対にジャングルジム側（Z > +120）へフォールバックせず実シュート領域内の実表面Yを計測する。
 */
function sampleConcreteWideChuteSurfaceCm(
  buckets: readonly UnitSourceBucket[],
  excludeBuckets: ReadonlySet<UnitSourceBucket>,
  unitMinY: number,
  landingFloorYCm: number,
  preferredBucket?: UnitSourceBucket,
): AnalyzedChuteCm {
  const MIN_X = 503;
  const MAX_X = 704;
  const CENTER_X = (MIN_X + MAX_X) * 0.5; // 603.5cm
  const TOP_Z = -88;
  const BOT_Z = -334;
  const STATIONS = 17;

  const collectTris = (targetBuckets: readonly UnitSourceBucket[]): BakedTriangle[] => {
    const out: BakedTriangle[] = [];
    for (let b = 0; b < targetBuckets.length; b += 1) {
      const bucket = targetBuckets[b];
      if (excludeBuckets.has(bucket)) continue;
      for (let i = 0; i < bucket.tris.length; i += 1) {
        const tri = bucket.tris[i];
        const info = computeTriFaceInfo(tri);
        if (!info) continue;
        if (Math.abs(info.ny) < 0.25 || info.area < 2) continue;
        if (info.cx < MIN_X - 8 || info.cx > MAX_X + 8) continue;
        if (info.cz < BOT_Z - 14 || info.cz > TOP_Z + 14) continue;
        if (info.cy < unitMinY - 4 || info.cy > landingFloorYCm + 18) continue;
        out.push(tri);
      }
    }
    return out;
  };

  let surfaceTris = preferredBucket ? collectTris([preferredBucket]) : [];
  if (surfaceTris.length < 2) {
    surfaceTris = collectTris(buckets);
  }

  const sampledY = new Float64Array(STATIONS);
  const hasSample = new Uint8Array(STATIONS);
  const lateralProbes = [0, 8, -8, 18, -18, 30, -30, 45, -45];

  for (let k = 0; k < STATIONS; k += 1) {
    const u = k / (STATIONS - 1);
    const pz = TOP_Z + (BOT_Z - TOP_Z) * u;
    const hits: number[] = [];
    for (let p = 0; p < lateralProbes.length; p += 1) {
      const px = CENTER_X + lateralProbes[p];
      for (let t = 0; t < surfaceTris.length; t += 1) {
        const yHit = evalTriYAtXZ(surfaceTris[t], px, pz);
        if (yHit !== null && yHit >= unitMinY - 2 && yHit <= landingFloorYCm + 12) {
          hits.push(yHit);
        }
      }
      if (hits.length > 0 && p <= 2) break;
    }
    if (hits.length > 0) {
      hits.sort((a, b) => a - b);
      sampledY[k] = hits[Math.floor(hits.length * 0.5)];
      hasSample[k] = 1;
    }
  }

  // 欠損ステーションを前後有効点または滑らかなS字降下プロファイルで補完
  const defaultBotY = unitMinY + 14;
  for (let k = 0; k < STATIONS; k += 1) {
    if (hasSample[k]) continue;
    let prev = k - 1;
    while (prev >= 0 && !hasSample[prev]) prev -= 1;
    let next = k + 1;
    while (next < STATIONS && !hasSample[next]) next += 1;
    if (prev >= 0 && next < STATIONS) {
      const f = (k - prev) / (next - prev);
      sampledY[k] = sampledY[prev] + (sampledY[next] - sampledY[prev]) * f;
    } else if (prev >= 0) {
      const u = (k - prev) / Math.max(1, STATIONS - 1 - prev);
      sampledY[k] = sampledY[prev] * (1 - u) + defaultBotY * u;
    } else if (next < STATIONS) {
      const u = k / Math.max(1, next);
      sampledY[k] = landingFloorYCm * (1 - u) + sampledY[next] * u;
    } else {
      const u = k / (STATIONS - 1);
      const sCurve = u * u * (3 - 2 * u);
      const blend = u * 0.65 + sCurve * 0.35;
      sampledY[k] = landingFloorYCm * (1 - blend) + defaultBotY * blend;
    }
  }

  // 単調非増加を保証
  sampledY[0] = Math.min(landingFloorYCm + 4, Math.max(landingFloorYCm - 12, sampledY[0]));
  for (let k = 1; k < STATIONS; k += 1) {
    if (sampledY[k] > sampledY[k - 1]) sampledY[k] = sampledY[k - 1];
  }

  const smoothY = new Float64Array(sampledY);
  for (let k = 1; k < STATIONS - 1; k += 1) {
    smoothY[k] = sampledY[k - 1] * 0.22 + sampledY[k] * 0.56 + sampledY[k + 1] * 0.22;
  }

  const dzStep = Math.abs(BOT_Z - TOP_Z) / (STATIONS - 1);
  const rawSlopes = new Float64Array(STATIONS);
  for (let k = 0; k < STATIONS; k += 1) {
    const iPrev = Math.max(0, k - 1);
    const iNext = Math.min(STATIONS - 1, k + 1);
    const dy = smoothY[iPrev] - smoothY[iNext];
    const distS = Math.max(1e-3, (iNext - iPrev) * dzStep);
    rawSlopes[k] = Math.max(0, Math.min(0.78, Math.atan2(dy, distS)));
  }

  const chuteSamples: ChuteSampleCm[] = [];
  for (let k = 0; k < STATIONS; k += 1) {
    const u = k / (STATIONS - 1);
    const pz = TOP_Z + (BOT_Z - TOP_Z) * u;
    const slopeSmoothed =
      k === 0
        ? rawSlopes[0] * 0.7 + rawSlopes[1] * 0.3
        : k === STATIONS - 1
          ? rawSlopes[STATIONS - 1] * 0.7 + rawSlopes[STATIONS - 2] * 0.3
          : rawSlopes[k - 1] * 0.25 + rawSlopes[k] * 0.5 + rawSlopes[k + 1] * 0.25;
    chuteSamples.push({
      x: CENTER_X,
      y: smoothY[k],
      z: pz,
      slopeRad: slopeSmoothed,
    });
  }

  const first = chuteSamples[0];
  const last = chuteSamples[STATIONS - 1];
  return {
    slideDirLocal: { x: 0, y: 0, z: -1 },
    slideEntryWait: { x: first.x, y: landingFloorYCm, z: first.z + 24 },
    slideStart: { x: first.x, y: first.y, z: first.z },
    slideEnd: { x: last.x, y: last.y, z: last.z },
    chuteSamples,
  };
}

/** 連続する重複ウェイポイントを除去しつつ始点（landing）と終点（slideEntryWait）を厳密保持する */
function buildCleanLandingWaypointsCm(points: readonly CmPoint[]): CmPoint[] {
  if (points.length <= 2) {
    return points.map((p) => ({ x: p.x, y: p.y, z: p.z }));
  }
  const out: CmPoint[] = [{ x: points[0].x, y: points[0].y, z: points[0].z }];
  for (let i = 1; i < points.length - 1; i += 1) {
    const prev = out[out.length - 1];
    const cur = points[i];
    const last = points[points.length - 1];
    if (
      Math.hypot(cur.x - prev.x, cur.z - prev.z) >= 8 &&
      Math.hypot(last.x - cur.x, last.z - cur.z) >= 8
    ) {
      out.push({ x: cur.x, y: cur.y, z: cur.z });
    }
  }
  const end = points[points.length - 1];
  out.push({ x: end.x, y: end.y, z: end.z });
  return out;
}

// ---------------------------------------------------------------------------
// 4遊具ユニット別の再統合・構造補修ビルダー
// ---------------------------------------------------------------------------

function buildBasketSwingUnit(
  buckets: readonly UnitSourceBucket[],
  metalRepairMat: THREE.MeshStandardMaterial,
  ownedGeometries: THREE.BufferGeometry[],
  uniformScale = 0.0108,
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

  // PHASE 5-FIX5c: 青いリング実メッシュ（swing_D_B_0）から前縁着座点＆左右リング縁把持点をロード時1回だけ計測
  const blueRingTris =
    seatBucket && seatBucket.tris.length > 0
      ? seatBucket.tris
      : swingBuckets.flatMap((b) => b.tris);
  const ringAnchors = sampleBasketSwingRingAnchorsCm(
    blueRingTris,
    barAlongX,
    uniformScale,
    seatBounds,
  );
  const ropeLengthCm = Math.max(80, pivotCm.y - ringAnchors.seatCm.y);

  return {
    container,
    swingPivot,
    swingPivotCm: pivotCm,
    swingSeatCm: ringAnchors.seatCm,
    swingRopeLenCm: ropeLengthCm,
    swingLocalAxis: barAlongX ? 'x' : 'z',
    swingLeftGripCm: ringAnchors.leftGripCm,
    swingRightGripCm: ringAnchors.rightGripCm,
    swingLeftRopeAxisCm: ringAnchors.leftTangentCm,
    swingRightRopeAxisCm: ringAnchors.rightTangentCm,
    swingRingCenterRadiusCm: ringAnchors.ringCenterRadiusCm,
    swingRingTubeHeightCm: ringAnchors.tubeHeightCm,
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

  // 黄色パーツ（すべり台斜路＆3段ステップ）の島を解析し、底面接地補修（5-F3c-1外観維持）＆シュート抽出
  const yellowBucket = buckets.find((b) => b.sourceName.includes('_Y_'));
  const stepParts: THREE.BufferGeometry[] = [];
  const baseParts: THREE.BufferGeometry[] = [];
  const metalParts: THREE.BufferGeometry[] = [];

  let chuteIsland: IslandSummary | null = null;

  if (yellowBucket) {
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

  const castleCore = computeBucketsBounds(
    buckets,
    (b) => b.sourceName.includes('_R_') || b.sourceName.includes('_B_'),
  );
  const coreRef = castleCore.count > 0 ? castleCore : allBounds;
  const coreCenterX = (coreRef.minX + coreRef.maxX) * 0.5;
  const coreCenterZ = (coreRef.minZ + coreRef.maxZ) * 0.5;

  // PHASE 5-FIX5b Step 1: まず実シュート（黄色斜路）を確定させ、踊り場の基準位置・基準高さを得る
  const castleChuteBucket: UnitSourceBucket[] = chuteIsland
    ? [
        {
          sourceName: chuteIsland.sourceName,
          material: chuteIsland.material,
          hasUv: chuteIsland.hasUv,
          tris: chuteIsland.tris,
          islands: [chuteIsland],
        },
      ]
    : yellowBucket
      ? [yellowBucket]
      : [...buckets];

  const initialMaxLandingY = Math.max(unitMinY + 180, allBounds.maxY - 25);
  const initialChute = analyzeRealSlideChutesCm(
    castleChuteBucket,
    new Set<UnitSourceBucket>(),
    unitMinY,
    initialMaxLandingY,
    null,
  );

  let slideDirLocal: CmPoint = { x: 0, y: 0, z: -1 };
  let slideStartCm: CmPoint = {
    x: coreCenterX,
    y: unitMinY + 135,
    z: coreCenterZ,
  };
  let slideEndCm: CmPoint = {
    x: coreCenterX,
    y: unitMinY + 16,
    z: allBounds.minZ,
  };
  let chuteSamplesCm: ChuteSampleCm[] = [];

  if (initialChute) {
    slideDirLocal = initialChute.slideDirLocal;
    slideStartCm = initialChute.slideStart;
    slideEndCm = initialChute.slideEnd;
    chuteSamplesCm = initialChute.chuteSamples;
  } else if (chuteIsland) {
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
    slideDirLocal = alongZ ? { x: 0, y: 0, z: exitDir } : { x: exitDir, y: 0, z: 0 };
    slideStartCm = alongZ
      ? { x: chuteIsland.cx, y: Math.max(unitMinY + 90, chuteIsland.maxY - 20), z: topCoord }
      : { x: topCoord, y: Math.max(unitMinY + 90, chuteIsland.maxY - 20), z: chuteIsland.cz };
    slideEndCm = alongZ
      ? { x: chuteIsland.cx, y: unitMinY + 18, z: botCoord }
      : { x: botCoord, y: unitMinY + 18, z: chuteIsland.cz };
  }

  // PHASE 5-FIX5b Step 2: シュート上端直後の実踊り場歩行床 Y と歩行可能エリアを実測（屋根・手すり完全除外）
  const deckProbeX = initialChute
    ? slideStartCm.x - slideDirLocal.x * 65
    : coreCenterX;
  const deckProbeZ = initialChute
    ? slideStartCm.z - slideDirLocal.z * 65
    : coreCenterZ;
  const chuteTopRefY = slideStartCm.y;

  const sampledDeckY = findLandingFloorYCm(
    buckets,
    new Set<UnitSourceBucket>(),
    deckProbeX,
    deckProbeZ,
    190,
    Math.max(unitMinY + 55, chuteTopRefY - 32),
    chuteTopRefY + 32,
  );
  let landingFloorYCm =
    sampledDeckY !== null
      ? Math.max(chuteTopRefY - 14, Math.min(chuteTopRefY + 14, sampledDeckY))
      : chuteTopRefY;

  const deckFloorBounds = computeWalkableDeckBoundsCm(
    buckets,
    new Set<UnitSourceBucket>(),
    deckProbeX,
    deckProbeZ,
    200,
    landingFloorYCm,
  );
  const deckRef = deckFloorBounds.count > 0 ? deckFloorBounds : coreRef;
  const deckWalkCx = (deckRef.minX + deckRef.maxX) * 0.5;
  const deckWalkCz = (deckRef.minZ + deckRef.maxZ) * 0.5;

  // PHASE 5-FIX5b Step 3: 3段ステップが単一島でも3枚独立島でも統合検出する多島クラスタリング階段解析
  interface StairCandidate {
    readonly tris: BakedTriangle[];
    readonly analyzed: AnalyzedStairCm;
    readonly bounds: CmBounds;
    readonly score: number;
  }

  const findBestStairCluster = (
    sourceIslands: readonly IslandSummary[],
  ): StairCandidate | null => {
    const filtered: IslandSummary[] = [];
    for (let i = 0; i < sourceIslands.length; i += 1) {
      const isl = sourceIslands[i];
      if (isl === chuteIsland || isl.tris.length < 8) continue;
      if (isl.minY >= landingFloorYCm - 8) continue;
      if (isl.maxY <= unitMinY + 12 || isl.maxY > landingFloorYCm + 42) continue;
      const spanXZ = Math.max(isl.maxX - isl.minX, isl.maxZ - isl.minZ);
      if (spanXZ > 240) continue;
      // 踊り場から極端に離れた併設うんてい等を除外
      const distDeck = Math.hypot(isl.cx - deckWalkCx, isl.cz - deckWalkCz);
      if (distDeck > 320) continue;
      filtered.push(isl);
    }
    if (filtered.length === 0) return null;

    // XZ AABB 隙間 75cm 以内のステップ島群を1つの階段ユニットへクラスタ統合
    const visited = new Uint8Array(filtered.length);
    const gapSq = 75 * 75;
    let best: StairCandidate | null = null;

    for (let i = 0; i < filtered.length; i += 1) {
      if (visited[i]) continue;
      visited[i] = 1;
      const queue = [i];
      const clusterTris: BakedTriangle[] = [];
      for (let q = 0; q < queue.length; q += 1) {
        const cur = filtered[queue[q]];
        for (let t = 0; t < cur.tris.length; t += 1) {
          clusterTris.push(cur.tris[t]);
        }
        for (let j = 0; j < filtered.length; j += 1) {
          if (visited[j]) continue;
          const cand = filtered[j];
          const gx = Math.max(cur.minX - cand.maxX, cand.minX - cur.maxX, 0);
          const gz = Math.max(cur.minZ - cand.maxZ, cand.minZ - cur.maxZ, 0);
          if (gx * gx + gz * gz <= gapSq) {
            visited[j] = 1;
            queue.push(j);
          }
        }
      }

      const analyzed = analyzeStairProfileCm(clusterTris, unitMinY, deckRef);
      if (!analyzed) continue;
      const sb = analyzed.bounds;
      if (sb.minY > unitMinY + 58) continue;
      if (sb.maxY < unitMinY + 42) continue;

      const sDirX = analyzed.alongZ ? 0 : analyzed.dir;
      const sDirZ = analyzed.alongZ ? analyzed.dir : 0;
      const toDeckX = deckWalkCx - analyzed.stairCx;
      const toDeckZ = deckWalkCz - analyzed.stairCz;
      const toDeckLen = Math.hypot(toDeckX, toDeckZ) || 1;
      const dotToDeck = (sDirX * toDeckX + sDirZ * toDeckZ) / toDeckLen;

      const topX = analyzed.alongZ ? analyzed.stairCx : analyzed.topCoord;
      const topZ = analyzed.alongZ ? analyzed.topCoord : analyzed.stairCz;
      const distTopToDeck = Math.hypot(topX - deckWalkCx, topZ - deckWalkCz);

      // 水平踏面面積 + 線形高さ上昇 + デッキ方向一致 + デッキ近接度で真の3段ステップを最優先選出
      const riseBonus = Math.min(130, analyzed.fittedRise) * (0.4 + analyzed.r2);
      const treadBonus = Math.min(180, Math.sqrt(Math.max(0, analyzed.treadArea)) * 3.0);
      const dirBonus = dotToDeck * 95;
      const distPenalty = Math.max(0, distTopToDeck - 120) * 0.65;
      const score = riseBonus + treadBonus + dirBonus - distPenalty;

      if (!best || score > best.score) {
        best = { tris: clusterTris, analyzed, bounds: sb, score };
      }
    }
    return best;
  };

  let bestStair = yellowBucket ? findBestStairCluster(yellowBucket.islands) : null;
  if (!bestStair || bestStair.analyzed.fittedRise < 20) {
    const allNonChuteIslands: IslandSummary[] = [];
    for (const bucket of buckets) {
      for (const isl of bucket.islands) {
        if (isl !== chuteIsland) allNonChuteIslands.push(isl);
      }
    }
    const fallbackStair = findBestStairCluster(allNonChuteIslands);
    if (fallbackStair && (!bestStair || fallbackStair.score > bestStair.score + 20)) {
      bestStair = fallbackStair;
    }
  }

  let landingCm: CmPoint = {
    x: deckWalkCx,
    y: landingFloorYCm,
    z: deckWalkCz,
  };
  let stairStartCm: CmPoint = {
    x: deckWalkCx - slideDirLocal.x * 160,
    y: unitMinY,
    z: deckWalkCz - slideDirLocal.z * 160,
  };
  let stairDirLocal: CmPoint = {
    x: slideDirLocal.x,
    y: 0,
    z: slideDirLocal.z,
  };
  let stairSamplesCm: CmPoint[] = [];

  if (bestStair) {
    const sb = bestStair.bounds;
    const { alongZ, entryCoord, topCoord, stairCx, stairCz } = bestStair.analyzed;
    let dir = bestStair.analyzed.dir;
    let effEntry = entryCoord;
    let effTop = topCoord;
    let rawSamples = bestStair.analyzed.samplesCm;

    // 階段の向きがデッキと逆を向いていないか最終検証（上昇幅が弱いときのみデッキ方向へ安全補正）
    const toDeckAlong = alongZ ? deckWalkCz - stairCz : deckWalkCx - stairCx;
    if (
      bestStair.analyzed.fittedRise < 28 &&
      Math.abs(toDeckAlong) > 25 &&
      Math.sign(toDeckAlong) !== dir
    ) {
      dir = (Math.sign(toDeckAlong) >= 0 ? 1 : -1) as 1 | -1;
      effEntry = dir > 0 ? (alongZ ? sb.minZ : sb.minX) : alongZ ? sb.maxZ : sb.maxX;
      effTop = dir > 0 ? (alongZ ? sb.maxZ : sb.maxX) : alongZ ? sb.minZ : sb.minX;
      rawSamples = [];
      for (let k = 0; k < 12; k += 1) {
        const u = k / 11;
        const coord = effEntry + (effTop - effEntry) * u;
        const py = unitMinY + (landingFloorYCm - unitMinY) * u;
        rawSamples.push(
          alongZ ? { x: stairCx, y: py, z: coord } : { x: coord, y: py, z: stairCz },
        );
      }
    }

    stairDirLocal = alongZ ? { x: 0, y: 0, z: dir } : { x: dir, y: 0, z: 0 };
    stairStartCm = alongZ
      ? { x: stairCx, y: unitMinY, z: effEntry - dir * 36 }
      : { x: effEntry - dir * 36, y: unitMinY, z: stairCz };

    // 最上段の先にある踊り場デッキ端座標を実測し、隙間があれば接続板を補完（5-F3c-1外観維持）
    const nearDeck = createEmptyBounds();
    for (const bucket of buckets) {
      for (const tri of bucket.tris) {
        forEachTriVertex(tri, (x, y, z) => {
          if (y < sb.maxY - 35 || y > sb.maxY + 48) return;
          const lateral = alongZ ? Math.abs(x - stairCx) : Math.abs(z - stairCz);
          const halfW = (alongZ ? sb.maxX - sb.minX : sb.maxZ - sb.minZ) * 0.5 + 22;
          if (lateral > halfW) return;
          const forward = ((alongZ ? z : x) - effTop) * dir;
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
      const horizGap = (deckEdge - effTop) * dir;
      const vertGap = landingFloorYCm - sb.maxY;

      // 階段最上段から踊り場床へ確実に一歩踏み込んだ位置を landingCm とする
      const landingAlong =
        dir > 0
          ? Math.max(effTop + 26, deckEdge + 26)
          : Math.min(effTop - 26, deckEdge - 26);
      landingCm = alongZ
        ? { x: stairCx, y: landingFloorYCm, z: landingAlong }
        : { x: landingAlong, y: landingFloorYCm, z: stairCz };

      if (
        (horizGap > 2.5 && horizGap < 110) ||
        (Math.abs(vertGap) > 3.0 && Math.abs(vertGap) < 45)
      ) {
        const c0 = Math.min(effTop - dir * 6, deckEdge + dir * 10);
        const c1 = Math.max(effTop - dir * 6, deckEdge + dir * 10);
        const bridgeTopY = Math.max(sb.maxY, landingFloorYCm);
        const bridgeBotY = Math.min(sb.maxY, landingFloorYCm) - 6;

        const bridge = alongZ
          ? makeTranslatedBoxCm(
              sb.minX,
              sb.maxX,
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
              sb.minZ,
              sb.maxZ,
              cmOrigin,
            );
        if (bridge) stepParts.push(bridge);

        if (vertGap > 18 && vertGap < 45) {
          const midStepY = sb.maxY + vertGap * 0.5;
          const riser = alongZ
            ? makeTranslatedBoxCm(
                sb.minX,
                sb.maxX,
                sb.maxY - 4,
                midStepY,
                Math.min(effTop - dir * 4, effTop + dir * 18),
                Math.max(effTop - dir * 4, effTop + dir * 18),
                cmOrigin,
              )
            : makeTranslatedBoxCm(
                Math.min(effTop - dir * 4, effTop + dir * 18),
                Math.max(effTop - dir * 4, effTop + dir * 18),
                sb.maxY - 4,
                midStepY,
                sb.minZ,
                sb.maxZ,
                cmOrigin,
              );
          if (riser) stepParts.push(riser);
        }
      }
    } else {
      landingCm = alongZ
        ? { x: stairCx, y: landingFloorYCm, z: effTop + dir * 28 }
        : { x: effTop + dir * 28, y: landingFloorYCm, z: stairCz };
    }

    // 踏面終端を踊り場高さへ滑らかに繋ぎ、常に階段方向へ前進する stairSamplesCm を確定
    const adjustedStairSamples = rawSamples.map((pt, idx) => {
      const f = idx / Math.max(1, rawSamples.length - 1);
      const yMaxAllowed = landingFloorYCm;
      const yVal =
        idx === 0
          ? unitMinY
          : idx === rawSamples.length - 1
            ? Math.min(yMaxAllowed, Math.max(pt.y, landingFloorYCm - 12))
            : Math.min(yMaxAllowed, pt.y * (1 - f * 0.15) + (unitMinY + (landingFloorYCm - unitMinY) * f) * (f * 0.15));
      return { x: pt.x, y: yVal, z: pt.z };
    });
    stairSamplesCm = [stairStartCm, ...adjustedStairSamples, landingCm];
  }

  // PHASE 5-FIX5b Step 4: 滑走口待機点と踊り場連続歩行ウェイポイント列を構築（ワープ・壁貫通ゼロ）
  const slideEntryWaitCm: CmPoint = {
    x: slideStartCm.x - slideDirLocal.x * 22,
    y: landingFloorYCm,
    z: slideStartCm.z - slideDirLocal.z * 22,
  };

  if (stairSamplesCm.length < 2) {
    stairSamplesCm = [stairStartCm, landingCm];
  }
  if (chuteSamplesCm.length < 2) {
    const fallbackSlope = Math.atan2(
      Math.max(10, slideStartCm.y - slideEndCm.y),
      Math.max(40, Math.hypot(slideEndCm.x - slideStartCm.x, slideEndCm.z - slideStartCm.z)),
    );
    chuteSamplesCm = [
      { ...slideStartCm, slopeRad: fallbackSlope * 0.7 },
      { ...slideEndCm, slopeRad: fallbackSlope * 0.35 },
    ];
  }

  // 階段最上段（landingCm）→（必要なら踊り場中央旋回点）→ 滑走口手前（slideEntryWaitCm）の連続経路
  const rawCastleWaypoints: CmPoint[] = [
    { x: landingCm.x, y: landingFloorYCm, z: landingCm.z },
  ];
  const deckDirectDist = Math.hypot(
    slideEntryWaitCm.x - landingCm.x,
    slideEntryWaitCm.z - landingCm.z,
  );
  const stairSlideDot =
    stairDirLocal.x * slideDirLocal.x + stairDirLocal.z * slideDirLocal.z;
  if (deckDirectDist > 38 && stairSlideDot < 0.75) {
    // L字またはU字ターン時は踊り場実歩行床中央寄りの旋回ウェイポイントを経由して柵擦れを防止
    const straightMidX = (landingCm.x + slideEntryWaitCm.x) * 0.5;
    const straightMidZ = (landingCm.z + slideEntryWaitCm.z) * 0.5;
    const rawMidX = straightMidX * 0.55 + deckWalkCx * 0.45;
    const rawMidZ = straightMidZ * 0.55 + deckWalkCz * 0.45;
    const margin = 18;
    const clampedMidX =
      deckFloorBounds.count > 0 && deckFloorBounds.maxX - deckFloorBounds.minX > margin * 2
        ? Math.max(
            deckFloorBounds.minX + margin,
            Math.min(deckFloorBounds.maxX - margin, rawMidX),
          )
        : rawMidX;
    const clampedMidZ =
      deckFloorBounds.count > 0 && deckFloorBounds.maxZ - deckFloorBounds.minZ > margin * 2
        ? Math.max(
            deckFloorBounds.minZ + margin,
            Math.min(deckFloorBounds.maxZ - margin, rawMidZ),
          )
        : rawMidZ;
    rawCastleWaypoints.push({ x: clampedMidX, y: landingFloorYCm, z: clampedMidZ });
  }
  rawCastleWaypoints.push({
    x: slideEntryWaitCm.x,
    y: landingFloorYCm,
    z: slideEntryWaitCm.z,
  });
  const landingWaypointsCm = buildCleanLandingWaypointsCm(rawCastleWaypoints);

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
      stairDirLocal,
      landing: landingCm,
      landingFloorYCm,
      slideEntryWait: slideEntryWaitCm,
      slideStart: slideStartCm,
      slideEnd: slideEndCm,
      slideDirLocal,
      stairSamples: stairSamplesCm,
      landingWaypoints: landingWaypointsCm,
      chuteSamples: chuteSamplesCm,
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
  // 実GLB確定構造（cm空間）:
  //   左の細いシュート: X∈[324, 404], Z∈[-336, -85] (-Z滑降)
  //   中央階段 (slider_2_concrete.1_0): X∈[415.3, 495.3], Z∈[-271.2, -88.0] (+Z方向へ登り)
  //   右の幅広シュート (slider_2_gray_0): X∈[503, 704], Z∈[-336, -85] (-Z方向へ滑降)
  //   頂上踊り場: Z∈[-85, +129]
  //   奥側 (Z > +120): ジャングルジム＆カーブはしご（滑走対象から完全除外）
  const stairsBucket = buckets.find((b) =>
    b.sourceName.includes('concrete.1'),
  );
  const brownBucket = buckets.find((b) => b.sourceName.includes('brown'));
  const grayBucket =
    buckets.find((b) => b.sourceName === 'slider_2_gray_0') ??
    buckets.find((b) => b.sourceName.includes('gray'));
  const deckBox =
    brownBucket && brownBucket.tris.length > 0
      ? computeTrisBounds(brownBucket.tris)
      : allBounds;

  const repairParts: THREE.BufferGeometry[] = [];

  let landingFloorYCm = unitMinY + 154;
  let stairCx = 455.3;
  let stairStartCm: CmPoint = {
    x: stairCx,
    y: unitMinY,
    z: -319.2,
  };
  const stairDirLocal: CmPoint = { x: 0, y: 0, z: 1 }; // 中央階段は常に +Z 方向へ登る
  let stairSamplesCm: CmPoint[] = [];
  let landingCm: CmPoint = {
    x: stairCx,
    y: landingFloorYCm,
    z: -36,
  };

  const analyzedStair =
    stairsBucket && stairsBucket.tris.length > 0
      ? analyzeStairProfileCm(stairsBucket.tris, unitMinY, deckBox)
      : null;

  if (stairsBucket && stairsBucket.tris.length > 0 && analyzedStair) {
    const sb = analyzedStair.bounds;
    stairCx = (sb.minX + sb.maxX) * 0.5;
    const lowCoord = sb.minZ; // Z≈-271.2（手前地上入口）
    const highCoord = sb.maxZ; // Z≈-88.0（頂上踊り場接続側）
    const dir = 1 as const;
    const stairTopY = Math.max(analyzedStair.stairTopY, sb.maxY - 4);

    // 1. 階段下の浮き（約13cm）を完全接地する基礎台座＋1段目アプローチステップ（5-F3c-1 外観完全保護）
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
      const entryStep = makeTranslatedBoxCm(
        sb.minX,
        sb.maxX,
        unitMinY,
        sb.minY + 1.5,
        Math.min(entryA, entryB),
        Math.max(entryA, entryB),
        cmOrigin,
      );
      if (entryStep) repairParts.push(entryStep);
    }

    // 実階段の1段目アプローチステップ（-28cm）より外側の開けた地上へ昇り口を設定
    stairStartCm = { x: stairCx, y: unitMinY, z: lowCoord - 48 };

    // 2. 階段最上段から踊り場・上部デッキまでの隙間を実測し、途切れがあればコンクリート踊り場スラブで自然に接続
    const deckProbe = createEmptyBounds();
    for (const bucket of buckets) {
      if (bucket === stairsBucket) continue;
      for (const tri of bucket.tris) {
        forEachTriVertex(tri, (x, y, z) => {
          if (z > 118) return; // Z > +120 のジャングルジムを完全除外
          if (y < sb.maxY - 45 || y > sb.maxY + 55) return;
          const lateral = Math.abs(x - stairCx);
          const halfW = (sb.maxX - sb.minX) * 0.5 + 32;
          if (lateral > halfW) return;
          const forward = z - highCoord;
          if (forward >= 1.0 && forward <= 165) {
            expandBoundsPoint(deckProbe, x, y, z);
          }
        });
      }
    }

    // 屋根・手すり・ジャングルジム（Z > +115）を除外した真の頂上踊り場床 Y を実測
    const sampledFloorY = findLandingFloorYCm(
      buckets,
      new Set<UnitSourceBucket>([stairsBucket]),
      530,
      20,
      260,
      Math.max(unitMinY + 60, stairTopY - 30),
      stairTopY + 45,
      brownBucket,
      (cx, cz) => cx >= 310 && cx <= 720 && cz >= -88 && cz <= 115,
    );

    let deckY = sampledFloorY !== null ? sampledFloorY : sb.maxY;
    if (deckProbe.count > 0) {
      const deckEdge = deckProbe.minZ;
      const gapForward = deckEdge - highCoord;
      if (sampledFloorY === null) {
        deckY = Math.max(
          sb.maxY,
          Math.min(sb.maxY + 35, deckProbe.minY + (deckProbe.maxY - deckProbe.minY) * 0.5),
        );
      }

      if (gapForward > 2.0 && gapForward < 160) {
        const spanA = highCoord - 8;
        const spanB = deckEdge + 16;
        const bridge = makeTranslatedBoxCm(
          sb.minX,
          sb.maxX,
          unitMinY,
          deckY,
          Math.min(spanA, spanB),
          Math.max(spanA, spanB),
          cmOrigin,
        );
        if (bridge) repairParts.push(bridge);

        const dy = deckY - sb.maxY;
        if (dy > 16 && dy < 40) {
          const riserA = highCoord - 4;
          const riserB = highCoord + 22;
          const riser = makeTranslatedBoxCm(
            sb.minX,
            sb.maxX,
            sb.maxY - 6,
            sb.maxY + dy * 0.5,
            Math.min(riserA, riserB),
            Math.max(riserA, riserB),
            cmOrigin,
          );
          if (riser) repairParts.push(riser);
        }
      }
    }

    landingFloorYCm = deckY;
    // 頂上踊り場（Z≈-40..+20）の手前側へ自然に着地する階段終点
    const landingZ0 = Math.max(-40, Math.min(-20, highCoord + 52));
    landingCm = { x: stairCx, y: landingFloorYCm, z: landingZ0 };

    // 階段サンプルが確実に +Z 昇順であることを保証して格納
    const orderedSamples =
      analyzedStair.alongZ && analyzedStair.dir === 1
        ? analyzedStair.samplesCm
        : analyzedStair.samplesCm.map((_, idx, arr) => {
            const u = idx / Math.max(1, arr.length - 1);
            return {
              x: stairCx,
              y: unitMinY + (landingFloorYCm - unitMinY) * u,
              z: lowCoord + (highCoord - lowCoord) * u,
            };
          });
    stairSamplesCm = [stairStartCm, ...orderedSamples, landingCm];
  } else {
    stairSamplesCm = [stairStartCm, landingCm];
  }

  // 3. PHASE 5-FIX5b: 右の幅広シュート（X∈[503,704], Z∈[-336,-85], -Z滑降）のみを厳密抽出
  //    ※奥側（Z > +120）のジャングルジム＆カーブはしご、左の細いシュート（X∈[324,404]）は完全除外
  const chuteExclude = new Set<UnitSourceBucket>();
  if (stairsBucket) chuteExclude.add(stairsBucket);
  if (brownBucket) chuteExclude.add(brownBucket);

  const wideChuteSlopedFilter = (
    cx: number,
    cz: number,
    downX: number,
    downZ: number,
  ): boolean =>
    cx >= 500 &&
    cx <= 712 &&
    cz >= -345 &&
    cz <= -75 &&
    downZ < -0.55 &&
    Math.abs(downX) < 0.65;

  const wideChuteSurfaceFilter = (cx: number, cz: number): boolean =>
    cx >= 496 && cx <= 716 && cz >= -350 && cz <= -65;

  const analyzedWideChute =
    analyzeRealSlideChutesCm(
      buckets,
      chuteExclude,
      unitMinY,
      landingFloorYCm,
      analyzedStair?.bounds ?? null,
      grayBucket,
      wideChuteSlopedFilter,
      wideChuteSurfaceFilter,
    ) ??
    sampleConcreteWideChuteSurfaceCm(
      buckets,
      chuteExclude,
      unitMinY,
      landingFloorYCm,
      grayBucket,
    );

  // 右幅広シュートの中心 X と滑走開始〜終了座標・-Z滑走方向を厳密確定
  const slideDirLocal: CmPoint = { x: 0, y: 0, z: -1 };
  const chuteSamplesCm: ChuteSampleCm[] = analyzedWideChute.chuteSamples.map((s, idx) => {
    const clampedX = Math.max(540, Math.min(668, s.x));
    const clampedZ = Math.max(-342, Math.min(-80, s.z));
    const clampedY =
      idx === 0
        ? Math.max(landingFloorYCm - 12, Math.min(landingFloorYCm + 4, s.y))
        : s.y;
    return {
      x: clampedX,
      y: clampedY,
      z: clampedZ,
      slopeRad: s.slopeRad,
    };
  });

  const firstChute = chuteSamplesCm[0];
  const lastChute = chuteSamplesCm[chuteSamplesCm.length - 1];
  const slideStartCm: CmPoint = {
    x: firstChute.x,
    y: firstChute.y,
    z: firstChute.z,
  };
  const slideEndCm: CmPoint = {
    x: lastChute.x,
    y: lastChute.y,
    z: lastChute.z,
  };
  const chuteCenterX = firstChute.x; // ~603.5cm

  // 滑走口直前の踊り場立ち待機点（右幅広シュート入口 Z≈-85 の手前側＝Z≈-62 で -Z 向きに整列）
  const slideEntryWaitCm: CmPoint = {
    x: chuteCenterX,
    y: landingFloorYCm,
    z: Math.max(-68, Math.min(-48, firstChute.z + 24)),
  };

  // 4. PHASE 5-FIX5b: 頂上踊り場（Z≈-40..+20）上の滑らかな5点右回りUターン歩行ウェイポイント列
  //    中央階段上端 (X≈455, Z≈-36) → 踊り場奥寄り曲線 (Z≈-14) → 右幅広シュート軸 (X≈603) → 入口待機 (Z≈-62)
  const uTurnApexZ = Math.max(-18, Math.min(12, landingCm.z + 24));
  const midX = (stairCx + chuteCenterX) * 0.5;
  const radiusX = Math.max(30, (chuteCenterX - stairCx) * 0.5);
  const arcBaseZ = Math.max(landingCm.z, slideEntryWaitCm.z + 28);
  const arcDepthZ = Math.max(18, uTurnApexZ - arcBaseZ + 14);
  const landingWaypointsCm = buildCleanLandingWaypointsCm([
    { x: landingCm.x, y: landingFloorYCm, z: landingCm.z },
    {
      x: midX - radiusX * 0.707,
      y: landingFloorYCm,
      z: arcBaseZ + arcDepthZ * 0.707,
    },
    {
      x: midX,
      y: landingFloorYCm,
      z: arcBaseZ + arcDepthZ,
    },
    {
      x: midX + radiusX * 0.707,
      y: landingFloorYCm,
      z: arcBaseZ + arcDepthZ * 0.707,
    },
    {
      x: chuteCenterX,
      y: landingFloorYCm,
      z: Math.max(slideEntryWaitCm.z + 18, arcBaseZ),
    },
    { x: slideEntryWaitCm.x, y: landingFloorYCm, z: slideEntryWaitCm.z },
  ]);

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
      stairDirLocal,
      landing: landingCm,
      landingFloorYCm,
      slideEntryWait: slideEntryWaitCm,
      slideStart: slideStartCm,
      slideEnd: slideEndCm,
      slideDirLocal,
      stairSamples: stairSamplesCm,
      landingWaypoints: landingWaypointsCm,
      chuteSamples: chuteSamplesCm,
    },
    cmOrigin,
  };
}

interface SpringHorseAssemblyCm {
  readonly trisByBucket: BakedTriangle[][];
  readonly allTris: BakedTriangle[];
  readonly bounds: CmBounds;
}

interface SpringHorseProfileCm {
  readonly pivot: CmPoint;
  readonly seat: CmPoint;
  readonly facingLocal: CmPoint;
  readonly leftHandle: CmPoint;
  readonly rightHandle: CmPoint;
  readonly leftFoot: CmPoint;
  readonly rightFoot: CmPoint;
  readonly saddleHalfWidthCm: number;
}

/**
 * PHASE 5-FIX5c: スプリング木馬の頭パーツ分身バグを構造的に根絶するクロス・マテリアル 3D 統合クラスタリング。
 * - 地面固定土台（コンクリート基礎・コイルスプリング下端）のみを静的側へ分離し、
 *   木馬本体を構成する全マテリアル（white / R / B / Y 全三角形＋上部 metal/gray）を重複ゼロで可動候補へ集約。
 * - 4cm 3D ボクセル26近傍 Union-Find ＋ XZ 重なり統合（gap <= 5cm）により、
 *   1基の木馬の頭・耳・首・胴体・鞍・尾・持ち手・足置き・コイル上部を必ず1つの可動ピボットへ統合し、
 *   頭だけの分離・分身・二重表示を数学的にゼロ化する。
 */
function clusterSpringHorseAssembliesCm(
  buckets: readonly UnitSourceBucket[],
  unitMinY: number,
  springCutY: number,
): {
  staticByBucket: BakedTriangle[][];
  horses: SpringHorseAssemblyCm[];
} {
  const staticByBucket: BakedTriangle[][] = buckets.map(() => []);
  const movableBucketIdx: number[] = [];
  const movableTris: BakedTriangle[] = [];

  for (let bIdx = 0; bIdx < buckets.length; bIdx += 1) {
    const bucket = buckets[bIdx];
    const name = bucket.sourceName;
    const isPaintedHorsePart =
      name.includes('white') ||
      name.includes('_R_') ||
      name.includes('_B_') ||
      name.includes('_Y_');
    const isConcreteBase = name.includes('concrete');

    for (let t = 0; t < bucket.tris.length; t += 1) {
      const tri = bucket.tris[t];
      const ty = (tri.y0 + tri.y1 + tri.y2) / 3;
      if (isPaintedHorsePart) {
        movableBucketIdx.push(bIdx);
        movableTris.push(tri);
      } else if (isConcreteBase && ty < unitMinY + 18) {
        staticByBucket[bIdx].push(tri);
      } else if (!isConcreteBase && ty < springCutY) {
        staticByBucket[bIdx].push(tri);
      } else {
        movableBucketIdx.push(bIdx);
        movableTris.push(tri);
      }
    }
  }

  const mCount = movableTris.length;
  if (mCount === 0) {
    return { staticByBucket, horses: [] };
  }

  // 1. 4cm 3D ボクセル空間で全マテリアル横断の連結成分を抽出
  const VOXEL_CM = 4.0;
  const invVoxel = 1 / VOXEL_CM;
  const voxelMap = new Map<string, number>();
  const voxelCoords: Array<[number, number, number]> = [];
  const triVoxel0 = new Int32Array(mCount);

  const getVoxelId = (x: number, y: number, z: number): number => {
    const vx = Math.floor(x * invVoxel);
    const vy = Math.floor(y * invVoxel);
    const vz = Math.floor(z * invVoxel);
    const key = `${vx},${vy},${vz}`;
    let id = voxelMap.get(key);
    if (id === undefined) {
      id = voxelCoords.length;
      voxelMap.set(key, id);
      voxelCoords.push([vx, vy, vz]);
    }
    return id;
  };

  // 全三角形の頂点＆重心をボクセル登録
  const triV1 = new Int32Array(mCount);
  const triV2 = new Int32Array(mCount);
  const triVc = new Int32Array(mCount);
  for (let i = 0; i < mCount; i += 1) {
    const t = movableTris[i];
    triVoxel0[i] = getVoxelId(t.x0, t.y0, t.z0);
    triV1[i] = getVoxelId(t.x1, t.y1, t.z1);
    triV2[i] = getVoxelId(t.x2, t.y2, t.z2);
    triVc[i] = getVoxelId(
      (t.x0 + t.x1 + t.x2) / 3,
      (t.y0 + t.y1 + t.y2) / 3,
      (t.z0 + t.z1 + t.z2) / 3,
    );
  }

  const vCount = voxelCoords.length;
  const parent = new Int32Array(vCount);
  for (let i = 0; i < vCount; i += 1) parent[i] = i;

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

  for (let i = 0; i < mCount; i += 1) {
    const a = triVoxel0[i];
    union(a, triV1[i]);
    union(a, triV2[i]);
    union(a, triVc[i]);
  }

  // 26近傍（3D 4cm 以内）のボクセルを結合し、同一木馬内の全マテリアル部品を物理接続
  for (let id = 0; id < vCount; id += 1) {
    const [vx, vy, vz] = voxelCoords[id];
    for (let dx = -1; dx <= 1; dx += 1) {
      for (let dy = -1; dy <= 1; dy += 1) {
        for (let dz = -1; dz <= 1; dz += 1) {
          if (dx === 0 && dy === 0 && dz === 0) continue;
          const nId = voxelMap.get(`${vx + dx},${vy + dy},${vz + dz}`);
          if (nId !== undefined && nId > id) {
            union(id, nId);
          }
        }
      }
    }
  }

  // 生コンポーネントへ集計
  interface RawComp {
    indices: number[];
    bounds: CmBounds;
  }
  const compMap = new Map<number, RawComp>();
  for (let i = 0; i < mCount; i += 1) {
    const rootId = find(triVoxel0[i]);
    let comp = compMap.get(rootId);
    if (!comp) {
      comp = { indices: [], bounds: createEmptyBounds() };
      compMap.set(rootId, comp);
    }
    comp.indices.push(i);
    expandBoundsTri(comp.bounds, movableTris[i]);
  }

  const rawList = Array.from(compMap.values());
  if (rawList.length === 0) {
    return { staticByBucket, horses: [] };
  }

  // 2. XZ 重なり統合（gap <= 5cm）：同一木馬上でわずかに浮いた頭・耳・目・鞍パネル・ハンドルを必ず1基へ統合
  //    隣接する別木馬同士は 30〜45cm 離れているため誤結合しない
  const compParent = new Int32Array(rawList.length);
  for (let i = 0; i < rawList.length; i += 1) compParent[i] = i;
  const findC = (a: number): number => {
    let r = a;
    while (compParent[r] !== r) r = compParent[r];
    let cur = a;
    while (compParent[cur] !== r) {
      const next = compParent[cur];
      compParent[cur] = r;
      cur = next;
    }
    return r;
  };
  const unionC = (a: number, b: number): void => {
    const ra = findC(a);
    const rb = findC(b);
    if (ra !== rb) compParent[rb] = ra;
  };

  const XZ_MERGE_GAP_CM = 5.0;
  for (let i = 0; i < rawList.length; i += 1) {
    const bi = rawList[i].bounds;
    for (let j = i + 1; j < rawList.length; j += 1) {
      const bj = rawList[j].bounds;
      const gapX = Math.max(bi.minX - bj.maxX, bj.minX - bi.maxX, 0);
      const gapZ = Math.max(bi.minZ - bj.maxZ, bj.minZ - bi.maxZ, 0);
      if (gapX <= XZ_MERGE_GAP_CM && gapZ <= XZ_MERGE_GAP_CM) {
        unionC(i, j);
      }
    }
  }

  const mergedMap = new Map<number, RawComp>();
  for (let i = 0; i < rawList.length; i += 1) {
    const r = findC(i);
    let m = mergedMap.get(r);
    if (!m) {
      m = { indices: [], bounds: createEmptyBounds() };
      mergedMap.set(r, m);
    }
    const src = rawList[i];
    for (let k = 0; k < src.indices.length; k += 1) {
      const idx = src.indices[k];
      m.indices.push(idx);
      expandBoundsTri(m.bounds, movableTris[idx]);
    }
  }

  const mergedList = Array.from(mergedMap.values());
  let maxTris = 0;
  for (let i = 0; i < mergedList.length; i += 1) {
    if (mergedList[i].indices.length > maxTris) maxTris = mergedList[i].indices.length;
  }

  // 3. 微小孤立破片（目・ボルト等の小部品）は 3D AABB 最短距離の主要木馬へ吸収（重複ゼロ・取りこぼしゼロ）
  const majorThreshold = Math.max(120, Math.floor(maxTris * 0.14));
  const majors: RawComp[] = [];
  const minors: RawComp[] = [];
  for (let i = 0; i < mergedList.length; i += 1) {
    if (mergedList[i].indices.length >= majorThreshold) {
      majors.push(mergedList[i]);
    } else {
      minors.push(mergedList[i]);
    }
  }
  if (majors.length === 0) {
    majors.push(...mergedList);
    minors.length = 0;
  }

  for (let i = 0; i < minors.length; i += 1) {
    const mn = minors[i];
    let bestH = 0;
    let bestDistSq = Infinity;
    for (let h = 0; h < majors.length; h += 1) {
      const mb = majors[h].bounds;
      const dx = Math.max(mb.minX - mn.bounds.maxX, mn.bounds.minX - mb.maxX, 0);
      const dy = Math.max(mb.minY - mn.bounds.maxY, mn.bounds.minY - mb.maxY, 0);
      const dz = Math.max(mb.minZ - mn.bounds.maxZ, mn.bounds.minZ - mb.maxZ, 0);
      const dSq = dx * dx + dy * dy + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestH = h;
      }
    }
    for (let k = 0; k < mn.indices.length; k += 1) {
      const idx = mn.indices[k];
      majors[bestH].indices.push(idx);
      expandBoundsTri(majors[bestH].bounds, movableTris[idx]);
    }
  }

  // X 座標順（左→右）へ整列して最終木馬アセンブリを構築
  majors.sort((a, b) => {
    const ax = (a.bounds.minX + a.bounds.maxX) * 0.5;
    const bx = (b.bounds.minX + b.bounds.maxX) * 0.5;
    return ax - bx;
  });

  const horses: SpringHorseAssemblyCm[] = majors.map((comp) => {
    const trisByBucket: BakedTriangle[][] = buckets.map(() => []);
    const allTris: BakedTriangle[] = [];
    for (let k = 0; k < comp.indices.length; k += 1) {
      const idx = comp.indices[k];
      const bIdx = movableBucketIdx[idx];
      const tri = movableTris[idx];
      trisByBucket[bIdx].push(tri);
      allTris.push(tri);
    }
    return {
      trisByBucket,
      allTris,
      bounds: comp.bounds,
    };
  });

  return { staticByBucket, horses };
}

/**
 * PHASE 5-FIX5c: 統合済み木馬1基の全三角形（頭・首・胴体・鞍・ハンドル・足置き・スプリング上部）から
 * 正面方向（高い頭・首側）・中央凹みサドル座面・胴体半幅・左右ハンドル・左右足置きを実測する。
 */
function analyzeSpringHorseProfileCm(
  horse: SpringHorseAssemblyCm,
  buckets: readonly UnitSourceBucket[],
  unitMinY: number,
  springCutY: number,
  bodyMinYGlobal: number,
  uniformScale: number,
): SpringHorseProfileCm {
  const safeScale = uniformScale > 1e-4 ? uniformScale : 0.0108;
  const hb = horse.bounds;
  const overallCx = (hb.minX + hb.maxX) * 0.5;
  const overallCz = (hb.minZ + hb.maxZ) * 0.5;

  // 1. コイルスプリング中心（ピボット位置）を metal バケット下帯から実測
  let springSumX = 0;
  let springSumZ = 0;
  let springCnt = 0;
  const springTopProbeY = Math.max(springCutY + 12, bodyMinYGlobal + 5);

  const metalTris: BakedTriangle[] = [];
  const bodyTris: BakedTriangle[] = [];
  for (let bIdx = 0; bIdx < buckets.length; bIdx += 1) {
    const tris = horse.trisByBucket[bIdx];
    if (tris.length === 0) continue;
    const isMetal = buckets[bIdx].sourceName.includes('metal');
    if (isMetal) {
      for (let i = 0; i < tris.length; i += 1) {
        const t = tris[i];
        metalTris.push(t);
        const ty = (t.y0 + t.y1 + t.y2) / 3;
        if (ty <= springTopProbeY) {
          springSumX += (t.x0 + t.x1 + t.x2) / 3;
          springSumZ += (t.z0 + t.z1 + t.z2) / 3;
          springCnt += 1;
        }
        if (ty >= bodyMinYGlobal - 2) {
          bodyTris.push(t);
        }
      }
    } else {
      for (let i = 0; i < tris.length; i += 1) {
        bodyTris.push(tris[i]);
      }
    }
  }

  const effectiveBodyTris = bodyTris.length > 0 ? bodyTris : horse.allTris;
  const bb = computeTrisBounds(effectiveBodyTris);
  const bodySpanX = Math.max(10, bb.maxX - bb.minX);
  const bodySpanZ = Math.max(10, bb.maxZ - bb.minZ);
  const bodySpanY = Math.max(20, bb.maxY - bb.minY);
  const longerZ = bodySpanZ >= bodySpanX;

  const pivotCm: CmPoint = {
    x: springCnt > 0 ? springSumX / springCnt : overallCx,
    y: clampCm(springCutY, unitMinY + 5, Math.max(unitMinY + 8, bb.minY - 1)),
    z: springCnt > 0 ? springSumZ / springCnt : overallCz,
  };

  // 2. 前後軸 u（長辺）と左右軸 lat（短辺）を設定し、最上部 22% バンド（頭・耳）から正面方向 headDir を確定
  const uMin = longerZ ? bb.minZ : bb.minX;
  const uMax = longerZ ? bb.maxZ : bb.maxX;
  const midU = (uMin + uMax) * 0.5;
  const halfL = Math.max(18, (uMax - uMin) * 0.5);
  const latCenter = longerZ
    ? (bb.minX + bb.maxX) * 0.5
    : (bb.minZ + bb.maxZ) * 0.5;
  const bodyLatSpan = longerZ ? bodySpanX : bodySpanZ;

  const headBandY = bb.maxY - Math.max(10, bodySpanY * 0.22);
  let headUSum = 0;
  let headUCnt = 0;
  let posHalfMaxY = -Infinity;
  let negHalfMaxY = -Infinity;

  for (let i = 0; i < effectiveBodyTris.length; i += 1) {
    forEachTriVertex(effectiveBodyTris[i], (x, y, z) => {
      const u = longerZ ? z : x;
      if (u >= midU) {
        if (y > posHalfMaxY) posHalfMaxY = y;
      } else if (y > negHalfMaxY) {
        negHalfMaxY = y;
      }
      if (y >= headBandY) {
        headUSum += u;
        headUCnt += 1;
      }
    });
  }

  let headDir: 1 | -1 = 1;
  if (headUCnt > 0 && Math.abs(headUSum / headUCnt - midU) > 3.0) {
    headDir = headUSum / headUCnt >= midU ? 1 : -1;
  } else {
    headDir = posHalfMaxY >= negHalfMaxY ? 1 : -1;
  }

  const headMeanU = headUCnt > 0 ? headUSum / headUCnt : midU + headDir * halfL * 0.65;
  const headPeakS = clampCm(((headMeanU - midU) * headDir) / halfL, 0.28, 0.95);

  // Three.js Y-up: fwd = (0, headDir) -> left = (headDir, 0); fwd = (headDir, 0) -> left = (0, -headDir)
  const fwdX = longerZ ? 0 : headDir;
  const fwdZ = longerZ ? headDir : 0;
  const leftX = longerZ ? headDir : 0;
  const leftZ = longerZ ? 0 : -headDir;

  // 3. 頭と尾の間にある中央の低い凹み（鞍部）からサドル座面座標を実測（頭の上へ座る不具合を構造的に根絶）
  const SADDLE_BINS = 16;
  const saddleSMin = -0.52;
  const saddleSMax = Math.min(0.18, headPeakS - 0.28);
  const saddleSpanS = Math.max(0.25, saddleSMax - saddleSMin);
  const maxAllowedSaddleY = bb.maxY - bodySpanY * 0.20;
  const minAllowedSaddleY = bb.minY + bodySpanY * 0.16;
  const centerBandHalfLat = Math.max(12, bodyLatSpan * 0.45);

  const binUpTopY = new Float64Array(SADDLE_BINS).fill(-Infinity);
  const binUpArea = new Float64Array(SADDLE_BINS);
  const binAnyTopY = new Float64Array(SADDLE_BINS).fill(-Infinity);

  for (let i = 0; i < effectiveBodyTris.length; i += 1) {
    const tri = effectiveBodyTris[i];
    const face = computeTriFaceInfo(tri);
    if (!face) continue;
    const lat = (longerZ ? face.cx : face.cz) - latCenter;
    if (Math.abs(lat) > centerBandHalfLat) continue;
    const u = longerZ ? face.cz : face.cx;
    const s = ((u - midU) * headDir) / halfL;
    if (s < saddleSMin || s > saddleSMax) continue;
    const bIdx = Math.min(
      SADDLE_BINS - 1,
      Math.max(0, Math.floor(((s - saddleSMin) / saddleSpanS) * SADDLE_BINS)),
    );
    const triMaxY = Math.max(tri.y0, tri.y1, tri.y2);
    if (triMaxY <= maxAllowedSaddleY && triMaxY > binAnyTopY[bIdx]) {
      binAnyTopY[bIdx] = triMaxY;
    }
    if (
      face.ny > 0.45 &&
      face.cy >= minAllowedSaddleY &&
      face.cy <= maxAllowedSaddleY
    ) {
      binUpArea[bIdx] += face.area;
      if (face.cy > binUpTopY[bIdx]) {
        binUpTopY[bIdx] = face.cy;
      }
    }
  }

  let bestBin = -1;
  let bestBinScore = Infinity;
  for (let b = 0; b < SADDLE_BINS; b += 1) {
    const hasUp = binUpArea[b] > 2.0 && Number.isFinite(binUpTopY[b]);
    const yVal = hasUp ? binUpTopY[b] : binAnyTopY[b];
    if (!Number.isFinite(yVal) || yVal < minAllowedSaddleY) continue;
    const binS = saddleSMin + ((b + 0.5) / SADDLE_BINS) * saddleSpanS;
    // 頭側より低い凹み（鞍谷）かつ中央やや後方（s≈-0.14）を強く優先
    const score = yVal + Math.abs(binS - -0.14) * 18 - (hasUp ? 6 : 0);
    if (score < bestBinScore) {
      bestBinScore = score;
      bestBin = b;
    }
  }

  const saddleS =
    bestBin >= 0
      ? saddleSMin + ((bestBin + 0.5) / SADDLE_BINS) * saddleSpanS
      : clampCm(-0.14, saddleSMin, saddleSMax);
  const saddleU = midU + headDir * saddleS * halfL;
  const saddleX = longerZ ? latCenter : saddleU;
  const saddleZ = longerZ ? saddleU : latCenter;

  // サドル位置で実三角形の厳密上面 Y をバリセントリック計測（±3cm 周囲含む）
  let exactSaddleY = -Infinity;
  const probeOffsets = [0, -2.5, 2.5];
  for (let ox = 0; ox < probeOffsets.length; ox += 1) {
    for (let oz = 0; oz < probeOffsets.length; oz += 1) {
      const px = saddleX + probeOffsets[ox];
      const pz = saddleZ + probeOffsets[oz];
      for (let i = 0; i < effectiveBodyTris.length; i += 1) {
        const tri = effectiveBodyTris[i];
        if (Math.min(tri.y0, tri.y1, tri.y2) > maxAllowedSaddleY) continue;
        const hy = evalTriYAtXZ(tri, px, pz);
        if (hy !== null && hy <= maxAllowedSaddleY && hy > exactSaddleY) {
          exactSaddleY = hy;
        }
      }
    }
  }

  const binFallbackY =
    bestBin >= 0
      ? Number.isFinite(binUpTopY[bestBin])
        ? binUpTopY[bestBin]
        : binAnyTopY[bestBin]
      : bb.minY + bodySpanY * 0.52;
  const rawSaddleY = Number.isFinite(exactSaddleY) ? exactSaddleY : binFallbackY;
  const saddleY = clampCm(
    rawSaddleY,
    bb.minY + bodySpanY * 0.28,
    bb.maxY - bodySpanY * 0.24,
  );
  const seatCm: CmPoint = { x: saddleX, y: saddleY, z: saddleZ };

  // 4. サドル位置での木馬胴体の実半幅を計測（脚が胴体へめり込まず自然に跨げる幅を確保）
  const latSamples: number[] = [];
  for (let i = 0; i < effectiveBodyTris.length; i += 1) {
    forEachTriVertex(effectiveBodyTris[i], (x, y, z) => {
      const u = longerZ ? z : x;
      if (Math.abs(u - saddleU) <= 18 && y >= bb.minY + 4 && y <= saddleY + 6) {
        latSamples.push(Math.abs((longerZ ? x : z) - latCenter));
      }
    });
  }
  latSamples.sort((a, b) => a - b);
  const p90Lat =
    latSamples.length > 0
      ? latSamples[Math.min(latSamples.length - 1, Math.floor(latSamples.length * 0.9))]
      : bodyLatSpan * 0.35;
  const saddleHalfWidthCm = clampCm(p90Lat, 7.5, 23.0);

  // 5. 持ち手ハンドル（前方首元）を metal 優先・首側面フォールバックで実測し、自然な腕リーチ内へ収める
  let hLeftAlong = 0;
  let hLeftY = 0;
  let hLeftLat = 0;
  let hLeftCnt = 0;
  let hRightAlong = 0;
  let hRightY = 0;
  let hRightLat = 0;
  let hRightCnt = 0;

  for (let i = 0; i < metalTris.length; i += 1) {
    forEachTriVertex(metalTris[i], (x, y, z) => {
      const dx = x - saddleX;
      const dz = z - saddleZ;
      const along = dx * fwdX + dz * fwdZ;
      const lat = dx * leftX + dz * leftZ;
      if (along >= 14 && along <= 54 && y >= saddleY + 12 && y <= bb.maxY + 4) {
        if (lat >= 6) {
          hLeftAlong += along;
          hLeftY += y;
          hLeftLat += lat;
          hLeftCnt += 1;
        } else if (lat <= -6) {
          hRightAlong += along;
          hRightY += y;
          hRightLat += -lat;
          hRightCnt += 1;
        }
      }
    });
  }

  const minHandleAlongCm = 0.22 / safeScale;
  const maxHandleAlongCm = 0.36 / safeScale;
  const minHandleRelYCm = 0.24 / safeScale;
  const maxHandleRelYCm = 0.42 / safeScale;
  const minHandleLatCm = 0.13 / safeScale;
  const maxHandleLatCm = 0.23 / safeScale;

  let handleAlongCm: number;
  let handleYCm: number;
  let handleLatCm: number;

  if (hLeftCnt >= 3 && hRightCnt >= 3) {
    const avgAlong = (hLeftAlong / hLeftCnt + hRightAlong / hRightCnt) * 0.5;
    const avgY = (hLeftY / hLeftCnt + hRightY / hRightCnt) * 0.5;
    const avgLat = (hLeftLat / hLeftCnt + hRightLat / hRightCnt) * 0.5;
    handleAlongCm = clampCm(avgAlong, minHandleAlongCm, maxHandleAlongCm);
    handleYCm =
      saddleY + clampCm(avgY - saddleY, minHandleRelYCm, maxHandleRelYCm);
    handleLatCm = clampCm(avgLat, minHandleLatCm, maxHandleLatCm);
  } else {
    // 金属ハンドル独立頂点がない場合は首元（サドル前方・首側面）を実測して把持点を設定
    const probeAlong = clampCm(halfL * 0.56, minHandleAlongCm, maxHandleAlongCm);
    let neckMaxLat = saddleHalfWidthCm * 0.85;
    for (let i = 0; i < effectiveBodyTris.length; i += 1) {
      forEachTriVertex(effectiveBodyTris[i], (x, y, z) => {
        const dx = x - saddleX;
        const dz = z - saddleZ;
        const along = dx * fwdX + dz * fwdZ;
        const absLat = Math.abs(dx * leftX + dz * leftZ);
        if (
          Math.abs(along - probeAlong) <= 10 &&
          y >= saddleY + 14 &&
          y <= bb.maxY - 4 &&
          absLat > neckMaxLat
        ) {
          neckMaxLat = absLat;
        }
      });
    }
    handleAlongCm = probeAlong;
    handleYCm = clampCm(
      saddleY + 0.33 / safeScale,
      saddleY + minHandleRelYCm,
      Math.min(bb.maxY - 6, saddleY + maxHandleRelYCm),
    );
    handleLatCm = clampCm(neckMaxLat + 2.5, minHandleLatCm, maxHandleLatCm);
  }

  const leftHandle: CmPoint = {
    x: saddleX + fwdX * handleAlongCm + leftX * handleLatCm,
    y: handleYCm,
    z: saddleZ + fwdZ * handleAlongCm + leftZ * handleLatCm,
  };
  const rightHandle: CmPoint = {
    x: saddleX + fwdX * handleAlongCm - leftX * handleLatCm,
    y: handleYCm,
    z: saddleZ + fwdZ * handleAlongCm - leftZ * handleLatCm,
  };

  // 6. 足置き（フットレスト）を metal 下部から実測（なければ胴体半幅の外側＋地面非干渉高さへ設定）
  let fAlongSum = 0;
  let fYSum = 0;
  let fLatSum = 0;
  let fCnt = 0;
  for (let i = 0; i < metalTris.length; i += 1) {
    forEachTriVertex(metalTris[i], (x, y, z) => {
      const dx = x - saddleX;
      const dz = z - saddleZ;
      const along = dx * fwdX + dz * fwdZ;
      const absLat = Math.abs(dx * leftX + dz * leftZ);
      if (
        along >= -14 &&
        along <= 34 &&
        y >= unitMinY + 10 &&
        y <= saddleY - 12 &&
        absLat >= saddleHalfWidthCm * 0.72
      ) {
        fAlongSum += along;
        fYSum += y;
        fLatSum += absLat;
        fCnt += 1;
      }
    });
  }

  const footLatCm = clampCm(
    fCnt >= 4 ? Math.max(fLatSum / fCnt, saddleHalfWidthCm + 5.5) : saddleHalfWidthCm + 8.0,
    0.185 / safeScale,
    0.275 / safeScale,
  );
  const footAlongCm = clampCm(
    fCnt >= 4 ? fAlongSum / fCnt : 0.075 / safeScale,
    -0.06 / safeScale,
    0.22 / safeScale,
  );
  // 地面 Y=0 を絶対に突き抜けない最低足首高さ（地上 +16cm 以上）を保証
  const minSafeFootYCm = unitMinY + 0.16 / safeScale;
  const footYCm = clampCm(
    fCnt >= 4 ? fYSum / fCnt + 5.0 : saddleY - 0.25 / safeScale,
    minSafeFootYCm,
    Math.max(minSafeFootYCm, saddleY - 0.14 / safeScale),
  );

  const leftFoot: CmPoint = {
    x: saddleX + fwdX * footAlongCm + leftX * footLatCm,
    y: footYCm,
    z: saddleZ + fwdZ * footAlongCm + leftZ * footLatCm,
  };
  const rightFoot: CmPoint = {
    x: saddleX + fwdX * footAlongCm - leftX * footLatCm,
    y: footYCm,
    z: saddleZ + fwdZ * footAlongCm - leftZ * footLatCm,
  };

  return {
    pivot: pivotCm,
    seat: seatCm,
    facingLocal: { x: fwdX, y: 0, z: fwdZ },
    leftHandle,
    rightHandle,
    leftFoot,
    rightFoot,
    saddleHalfWidthCm,
  };
}

function buildSpringRidersUnit(
  buckets: readonly UnitSourceBucket[],
  metalRepairMat: THREE.MeshStandardMaterial,
  ownedGeometries: THREE.BufferGeometry[],
  uniformScale = 0.0108,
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

  // 木馬本体塗装パーツ（white / R / B / Y）の最下端からコイルスプリング中央支点高さを算出
  const bodyPaintBounds = computeBucketsBounds(
    buckets,
    (b) =>
      b.sourceName.includes('white') ||
      b.sourceName.includes('_R_') ||
      b.sourceName.includes('_B_') ||
      b.sourceName.includes('_Y_'),
  );
  const bodyMinYGlobal =
    bodyPaintBounds.count > 0 ? bodyPaintBounds.minY : unitMinY + 22;
  const springCutY =
    bodyMinYGlobal > unitMinY + 6
      ? unitMinY + clampCm((bodyMinYGlobal - unitMinY) * 0.52, 6, 13.5)
      : unitMinY + 10;

  const container = new THREE.Group();
  container.name = 'SpringRidersLocal';

  // PHASE 5-FIX5c: 全マテリアル横断 3D 連結クラスタリングで木馬1基まるごとを重複ゼロで統合
  const { staticByBucket, horses } = clusterSpringHorseAssembliesCm(
    buckets,
    unitMinY,
    springCutY,
  );

  // 1. 静的地面土台＆コイルスプリング下端のみを container 直下へ配置
  for (let bIdx = 0; bIdx < buckets.length; bIdx += 1) {
    const sTris = staticByBucket[bIdx];
    if (sTris.length === 0) continue;
    const bucket = buckets[bIdx];
    const geo = buildGeometryFromTris(
      sTris,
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

  const baseRepairParts: THREE.BufferGeometry[] = [];
  const seats: Array<{
    seat: CmPoint;
    pivot: CmPoint;
    facingLocal: CmPoint;
    riderPivot: THREE.Group | null;
    leftHandle: CmPoint;
    rightHandle: CmPoint;
    leftFoot: CmPoint;
    rightFoot: CmPoint;
    saddleHalfWidthCm: number;
  }> = [];

  if (horses.length > 0) {
    for (let idx = 0; idx < horses.length; idx += 1) {
      const horse = horses[idx];
      const profile = analyzeSpringHorseProfileCm(
        horse,
        buckets,
        unitMinY,
        springCutY,
        bodyMinYGlobal,
        uniformScale,
      );

      // 各木馬1基ごとの単一可動ピボット（頭・耳・首・胴体・鞍・ハンドル・足置き・スプリング上部を全統合）
      const pivotGroup = new THREE.Group();
      pivotGroup.name = `SpringRiderPivot_${idx}`;
      pivotGroup.position.set(
        profile.pivot.x - cmOrigin.x,
        profile.pivot.y - cmOrigin.y,
        profile.pivot.z - cmOrigin.z,
      );
      container.add(pivotGroup);

      for (let bIdx = 0; bIdx < buckets.length; bIdx += 1) {
        const hTris = horse.trisByBucket[bIdx];
        if (hTris.length === 0) continue;
        const bucket = buckets[bIdx];
        const geo = buildGeometryFromTris(
          hTris,
          bucket.hasUv,
          profile.pivot.x,
          profile.pivot.y,
          profile.pivot.z,
        );
        ownedGeometries.push(geo);
        const mesh = new THREE.Mesh(geo, bucket.material);
        mesh.name = `spring_rider_${idx}_${bucket.sourceName}`;
        mesh.castShadow = false;
        mesh.receiveShadow = true;
        pivotGroup.add(mesh);
      }

      // 木馬直下の接地チェック（浮いている場合のみ静的フランジ台座を地面へ補完）
      let localMinY = Infinity;
      for (const bucket of buckets) {
        for (const tri of bucket.tris) {
          forEachTriVertex(tri, (x, y, z) => {
            if (
              Math.abs(x - profile.pivot.x) <= 26 &&
              Math.abs(z - profile.pivot.z) <= 26
            ) {
              if (y < localMinY) localMinY = y;
            }
          });
        }
      }
      if (!Number.isFinite(localMinY)) localMinY = horse.bounds.minY;
      const floatGap = localMinY - unitMinY;
      if (floatGap > 2.5 && floatGap < 55) {
        const post = makeCylinderBetweenCm(
          profile.pivot.x,
          unitMinY,
          profile.pivot.z,
          profile.pivot.x,
          localMinY + 3.5,
          profile.pivot.z,
          5.0,
          cmOrigin,
          10,
        );
        if (post) baseRepairParts.push(post);
        const plate = makeCylinderBetweenCm(
          profile.pivot.x,
          unitMinY,
          profile.pivot.z,
          profile.pivot.x,
          unitMinY + 4.0,
          profile.pivot.z,
          14.0,
          cmOrigin,
          12,
        );
        if (plate) baseRepairParts.push(plate);
      }

      seats.push({
        seat: profile.seat,
        pivot: profile.pivot,
        facingLocal: profile.facingLocal,
        riderPivot: pivotGroup,
        leftHandle: profile.leftHandle,
        rightHandle: profile.rightHandle,
        leftFoot: profile.leftFoot,
        rightFoot: profile.rightFoot,
        saddleHalfWidthCm: profile.saddleHalfWidthCm,
      });
    }
  } else {
    const fallbackSeat: CmPoint = {
      x: cmOrigin.x,
      y: allBounds.maxY - 26,
      z: cmOrigin.z,
    };
    seats.push({
      seat: fallbackSeat,
      pivot: { x: cmOrigin.x, y: unitMinY + 12, z: cmOrigin.z },
      facingLocal: { x: 0, y: 0, z: 1 },
      riderPivot: null,
      leftHandle: { x: fallbackSeat.x + 16, y: fallbackSeat.y + 30, z: fallbackSeat.z + 28 },
      rightHandle: { x: fallbackSeat.x - 16, y: fallbackSeat.y + 30, z: fallbackSeat.z + 28 },
      leftFoot: { x: fallbackSeat.x + 21, y: fallbackSeat.y - 24, z: fallbackSeat.z + 7 },
      rightFoot: { x: fallbackSeat.x - 21, y: fallbackSeat.y - 24, z: fallbackSeat.z + 7 },
      saddleHalfWidthCm: 13,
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
  const swingSpecScale =
    PARK_FACILITY_PLACEMENTS.find((p) => p.unitKey === 'basket_swing')?.uniformScale ??
    0.0108;
  const springSpecScale =
    PARK_FACILITY_PLACEMENTS.find((p) => p.unitKey === 'spring_riders')?.uniformScale ??
    0.0108;
  const builtPlaygrounds: Record<ParkPlaygroundKind, BuiltUnitLocal | null> = {
    basket_swing: buildBasketSwingUnit(
      unitBuckets.basket_swing,
      metalRepairMat,
      ownedGeometries,
      swingSpecScale,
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
      springSpecScale,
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

    // PHASE 5-FIX5b: 手動の回転式を廃止し、updateMatrixWorld(true) 済みの実変換行列 (localToWorld) のみで
    // cm ローカル点群・方向ベクトルをワールド座標へ厳密変換する（実メッシュと 0.0mm 一致を保証）
    wrapper.updateMatrixWorld(true);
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
      const originW = cmToWorld(built.cmOrigin);
      const tipW = cmToWorld({
        x: built.cmOrigin.x + dx * 100,
        y: built.cmOrigin.y,
        z: built.cmOrigin.z + dz * 100,
      });
      const wx = tipW.x - originW.x;
      const wz = tipW.z - originW.z;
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
      const pCm = built.swingPivotCm;
      const lgCm = built.swingLeftGripCm ?? {
        x: built.swingSeatCm.x + (swingLocalAxis === 'x' ? 27 : -1),
        y: built.swingSeatCm.y + 3.2,
        z: built.swingSeatCm.z + (swingLocalAxis === 'x' ? -1 : -27),
      };
      const rgCm = built.swingRightGripCm ?? {
        x: built.swingSeatCm.x + (swingLocalAxis === 'x' ? -27 : -1),
        y: built.swingSeatCm.y + 3.2,
        z: built.swingSeatCm.z + (swingLocalAxis === 'x' ? -1 : 27),
      };
      const leftTangentLocalInPivot = built.swingLeftRopeAxisCm ?? {
        x: swingLocalAxis === 'x' ? 0.94 : -0.34,
        y: 0,
        z: swingLocalAxis === 'x' ? -0.34 : -0.94,
      };
      const rightTangentLocalInPivot = built.swingRightRopeAxisCm ?? {
        x: swingLocalAxis === 'x' ? -0.94 : -0.34,
        y: 0,
        z: swingLocalAxis === 'x' ? -0.34 : 0.94,
      };
      const leftRingGripLocalInPivot: WorldPoint3 = {
        x: lgCm.x - pCm.x,
        y: lgCm.y - pCm.y,
        z: lgCm.z - pCm.z,
      };
      const rightRingGripLocalInPivot: WorldPoint3 = {
        x: rgCm.x - pCm.x,
        y: rgCm.y - pCm.y,
        z: rgCm.z - pCm.z,
      };
      swingAnchor = {
        pivotWorld,
        seatWorld,
        ropeLength: (built.swingRopeLenCm ?? 190) * spec.uniformScale,
        swingLocalAxis,
        swingForwardDir,
        swingPivot: built.swingPivot,
        leftGripLocalInPivot: leftRingGripLocalInPivot,
        rightGripLocalInPivot: rightRingGripLocalInPivot,
        leftRopeAxisLocalInPivot: leftTangentLocalInPivot,
        rightRopeAxisLocalInPivot: rightTangentLocalInPivot,
        leftRingGripLocalInPivot,
        rightRingGripLocalInPivot,
        leftRingTangentLocalInPivot: leftTangentLocalInPivot,
        rightRingTangentLocalInPivot: rightTangentLocalInPivot,
        ringCenterRadiusM: (built.swingRingCenterRadiusCm ?? 86) * spec.uniformScale,
        ringTubeHeightM: (built.swingRingTubeHeightCm ?? 11) * spec.uniformScale,
      };
      interactPoint = {
        x: seatWorld.x + swingForwardDir.x * 1.15,
        y: 0,
        z: seatWorld.z + swingForwardDir.z * 1.15,
      };
      interactRadius = 3.2;
    }

    let slideAnchor: ParkPlaygroundAnchor['slide'];
    if (
      (spec.unitKey === 'castle_slide' || spec.unitKey === 'concrete_slide') &&
      built.slideAnchorsCm
    ) {
      const sa = built.slideAnchorsCm;
      const stairStartWorldRaw = cmToWorld(sa.stairStart);
      const stairStartWorld: WorldPoint3 = {
        x: stairStartWorldRaw.x,
        y: 0,
        z: stairStartWorldRaw.z,
      };
      const landingWorldRaw = cmToWorld(sa.landing);
      const landingFloorY = Math.max(
        0.1,
        cmToWorld({
          x: sa.landing.x,
          y: sa.landingFloorYCm,
          z: sa.landing.z,
        }).y,
      );
      const landingWorld: WorldPoint3 = {
        x: landingWorldRaw.x,
        y: landingFloorY,
        z: landingWorldRaw.z,
      };
      const slideEntryWaitRaw = cmToWorld(sa.slideEntryWait);
      const slideEntryWaitWorld: WorldPoint3 = {
        x: slideEntryWaitRaw.x,
        y: landingFloorY,
        z: slideEntryWaitRaw.z,
      };

      const stairSamples: WorldPoint3[] = sa.stairSamples.map((pt, idx) => {
        if (idx === 0) return { ...stairStartWorld };
        if (idx === sa.stairSamples.length - 1) return { ...landingWorld };
        const w = cmToWorld(pt);
        return { x: w.x, y: Math.max(0, Math.min(landingFloorY, w.y)), z: w.z };
      });
      if (stairSamples.length < 2) {
        stairSamples.length = 0;
        stairSamples.push({ ...stairStartWorld }, { ...landingWorld });
      }

      const landingWaypoints: WorldPoint3[] = sa.landingWaypoints.map((pt, idx) => {
        if (idx === 0) return { ...landingWorld };
        if (idx === sa.landingWaypoints.length - 1) return { ...slideEntryWaitWorld };
        const w = cmToWorld(pt);
        return { x: w.x, y: landingFloorY, z: w.z };
      });
      if (landingWaypoints.length < 2) {
        landingWaypoints.length = 0;
        landingWaypoints.push({ ...landingWorld }, { ...slideEntryWaitWorld });
      }

      const chuteSamples = sa.chuteSamples.map((s) => {
        const w = cmToWorld(s);
        return {
          x: w.x,
          y: Math.max(0.02, w.y),
          z: w.z,
          slopeRad: s.slopeRad,
        };
      });

      const slideStartWorld: WorldPoint3 =
        chuteSamples.length > 0
          ? { x: chuteSamples[0].x, y: chuteSamples[0].y, z: chuteSamples[0].z }
          : cmToWorld(sa.slideStart);
      const slideEndWorld: WorldPoint3 =
        chuteSamples.length > 0
          ? {
              x: chuteSamples[chuteSamples.length - 1].x,
              y: chuteSamples[chuteSamples.length - 1].y,
              z: chuteSamples[chuteSamples.length - 1].z,
            }
          : cmToWorld(sa.slideEnd);

      // 登り向き・滑走向きは localToWorld 変換済みの実始点→実終点ベクトルから直接算出（逆転・角度ミスを構造的に根絶）
      const stairDx = landingWorld.x - stairStartWorld.x;
      const stairDz = landingWorld.z - stairStartWorld.z;
      const stairHorizLen = Math.hypot(stairDx, stairDz);
      const stairDirWorld =
        stairHorizLen > 0.2
          ? { x: stairDx / stairHorizLen, y: 0, z: stairDz / stairHorizLen }
          : localDirToWorld(sa.stairDirLocal.x, sa.stairDirLocal.z);

      const slideDx = slideEndWorld.x - slideStartWorld.x;
      const slideDz = slideEndWorld.z - slideStartWorld.z;
      const slideHorizLen = Math.hypot(slideDx, slideDz);
      const slideDirWorld =
        slideHorizLen > 0.2
          ? { x: slideDx / slideHorizLen, y: 0, z: slideDz / slideHorizLen }
          : localDirToWorld(sa.slideDirLocal.x, sa.slideDirLocal.z);

      // 階段入口手前の OBB 外側クリアランス地上座標を wrapper.worldToLocal で厳密算出（開始すり抜けを構造的に防止）
      const obbClearHalfW = finalW * 0.5 + 0.58;
      const obbClearHalfD = finalD * 0.5 + 0.58;
      let trigX = stairStartWorld.x - stairDirWorld.x * 0.45;
      let trigZ = stairStartWorld.z - stairDirWorld.z * 0.45;
      for (let step = 0; step < 16; step += 1) {
        tmpVec.set(trigX, 0, trigZ);
        wrapper.worldToLocal(tmpVec);
        if (Math.abs(tmpVec.x) >= obbClearHalfW || Math.abs(tmpVec.z) >= obbClearHalfD) {
          break;
        }
        trigX -= stairDirWorld.x * 0.16;
        trigZ -= stairDirWorld.z * 0.16;
      }
      const stairTriggerWorld: WorldPoint3 = { x: trigX, y: 0, z: trigZ };

      slideAnchor = {
        stairStartWorld,
        landingWorld,
        slideStartWorld,
        slideEndWorld,
        stairTriggerWorld,
        stairDirWorld,
        landingFloorY,
        slideEntryWaitWorld,
        slideDirWorld,
        stairSamples,
        landingWaypoints,
        chuteSamples,
        colliderObb: {
          cx: spec.x,
          cz: spec.z,
          halfW: finalW * 0.5,
          halfD: finalD * 0.5,
          yaw: spec.yaw,
        },
      };
      interactPoint = stairTriggerWorld;
      interactRadius = 2.15;
    }

    let springRidersAnchor: ParkPlaygroundAnchor['springRiders'];
    if (spec.unitKey === 'spring_riders' && built.springRiderSeatsCm) {
      springRidersAnchor = built.springRiderSeatsCm.map((entry, idx) => {
        const pivotObj = entry.riderPivot ?? wrapper;
        pivotObj.updateMatrixWorld(true);
        const toPivotLocal = (pCm: CmPoint): WorldPoint3 => {
          const w = cmToWorld(pCm);
          tmpVec.set(w.x, w.y, w.z);
          pivotObj.worldToLocal(tmpVec);
          return { x: tmpVec.x, y: tmpVec.y, z: tmpVec.z };
        };
        return {
          index: idx,
          seatWorld: cmToWorld(entry.seat),
          pivotWorld: cmToWorld(entry.pivot),
          facingDir: localDirToWorld(entry.facingLocal.x, entry.facingLocal.z),
          riderPivot: pivotObj,
          leftHandleLocalInPivot: toPivotLocal(entry.leftHandle),
          rightHandleLocalInPivot: toPivotLocal(entry.rightHandle),
          leftFootLocalInPivot: toPivotLocal(entry.leftFoot),
          rightFootLocalInPivot: toPivotLocal(entry.rightFoot),
          saddleHalfWidthM: entry.saddleHalfWidthCm * spec.uniformScale,
        };
      });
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
