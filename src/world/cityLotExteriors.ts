import * as THREE from 'three';
import { CITY_METRICS, type CollisionWorld } from './collisionWorld';
import { applySharedMetalPbr, mergeSimpleGeometries } from './infraGeometry';
import {
  isSharedPbrTexture,
  samplePeriodicNoise,
  type SharedPbrTexturePack,
} from './sharedPbrTextures';
import type { PropImpactSystem } from './propImpactSystem';

export type LotDistrictKind = 'residential' | 'commercial' | 'roadside_commercial';
export type LotFenceStyle = 'block_fence' | 'hedge' | 'commercial_open' | 'existing_walls';
export type LotYardSurfaceKind = 'gravel' | 'lawn' | 'tile_plaza' | 'asphalt_parking';
export type LotFutureSlotTag = 'standard' | 'home_garage_candidate' | 'konbini_candidate';

export interface LotRect2D {
  /** ワールド中心 X (m) */
  readonly cx: number;
  /** ワールド中心 Z (m) */
  readonly cz: number;
  /** ワールド X 幅 (m) */
  readonly width: number;
  /** ワールド Z 奥行 (m) */
  readonly depth: number;
}

export interface LotParkingSpec extends LotRect2D {
  /** 駐車枠数 (1..3) */
  readonly stallCount: number;
  /** 駐車車両の前後方向軸 ('x' = 東西向き駐車, 'z' = 南北向き駐車) */
  readonly stallAxis: 'x' | 'z';
  /** 車止めブロック設置側 (+1 または -1、駐車枠の奥側) */
  readonly stopperSide: 1 | -1;
  /** 既設GLB駐車場上に白線・車止めのみ載せる場合 true（ベース舗装の重複を回避） */
  readonly surfaceProvidedByGlb?: boolean;
  /** 白線・車止め描画用の基準表面 Y オーバーライド (m) */
  readonly surfaceYOverride?: number;
  /** PHASE 5-HOME1: ビルトインガレージ車路など屋外白線・車止めを省略する場合 true */
  readonly skipMarkings?: boolean;
}

export interface CityLotRecord {
  /** 敷地固有 ID */
  readonly lotId: string;
  /** 対応する cityLayout.ts / g2GlbEnhancements.ts の建物 ID（予備区画は null） */
  readonly buildingInstanceId: string | null;
  /** 地区・用途種別 */
  readonly district: LotDistrictKind;
  /** エリア区分 */
  readonly sector: string;
  /** 敷地中心 X (m) */
  readonly cx: number;
  /** 敷地中心 Z (m) */
  readonly cz: number;
  /** 敷地幅 X (m) */
  readonly width: number;
  /** 敷地奥行 Z (m) */
  readonly depth: number;
  /** 道路・正面方向ベクトル（単位長） */
  readonly frontDirX: number;
  readonly frontDirZ: number;
  /** 基準地面高さ Y (m) — 内側街区 0.12 / 外周エリア 0.00 */
  readonly baseY: number;
  /** 境界外構スタイル */
  readonly fenceStyle: LotFenceStyle;
  /** 庭・敷地ベース舗装種別 */
  readonly yardSurface: LotYardSurfaceKind;
  /** 建物外壁の概算占有矩形（敷地外構の非干渉＆次フェーズ参照用） */
  readonly buildingFootprint: LotRect2D;
  /** 敷地内駐車スペース（車両進入可・白線＆車止め配置） */
  readonly parkingSpace?: LotParkingSpec;
  /** 道路側歩道→玄関を結ぶ敷石アプローチ（常に開口・無障害） */
  readonly approachPath?: LotRect2D;
  /** 門柱設置座標（玄関アプローチ脇） */
  readonly gatePillar?: { readonly x: number; readonly z: number; readonly yaw: number };
  /** 庭・空きスペース（PHASE 5-CITY2 街小物 / 5-HOME1 自宅ガレージ差し替え参照用） */
  readonly openYardRects: readonly LotRect2D[];
  /** 将来フェーズ向けスロット候補タグ */
  readonly futureSlotTag: LotFutureSlotTag;
}

export interface CityLotExteriorsOptions {
  sharedPbr?: SharedPbrTexturePack;
  asphaltMaterial?: THREE.MeshStandardMaterial;
  propImpactSystem?: PropImpactSystem;
}

export interface CityLotExteriorsStats {
  lotCount: number;
  pavingTileCount: number;
  blockWallSegmentCount: number;
  metalFenceSegmentCount: number;
  hedgeSegmentCount: number;
  gatePillarCount: number;
  guardPipeSegmentCount: number;
  parkingLineCount: number;
  wheelStopCount: number;
  parkingPoleCount: number;
  colliderCount: number;
  drawCalls: number;
  estimatedVramWithMipmapsMB: number;
}

export interface CityLotExteriorsHandle {
  group: THREE.Group;
  getLotRecords: () => readonly CityLotRecord[];
  getLotByBuildingId: (instanceId: string) => CityLotRecord | undefined;
  getWettableMaterials: () => readonly THREE.MeshStandardMaterial[];
  getVegetationMaterials: () => readonly THREE.MeshStandardMaterial[];
  setNightFactor: (factor: number) => void;
  getStats: () => CityLotExteriorsStats;
  dispose: () => void;
}

interface WallSegmentDef {
  id: string;
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  baseY: number;
  kind: 'block_fence' | 'block_low' | 'hedge';
}

interface GuardPipeRunDef {
  id: string;
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  baseY: number;
}

interface ParkingPoleDef {
  id: string;
  x: number;
  z: number;
  baseY: number;
}

const SW_Y = CITY_METRICS.sidewalkHeight; // 0.12

// ---------------------------------------------------------------------------
// Z-fighting 防止 Y 階層定数（既存地面 0.120/-0.018・歩道 0.002・AOデカール 0.125/0.008 と完全非干渉）
// ---------------------------------------------------------------------------
const INNER_LOT_BASE_Y = SW_Y + 0.0024; // 0.1224 (歩道 0.120 の直上、AO 0.125 の下)
const INNER_LOT_OVERLAY_Y = SW_Y + 0.0038; // 0.1238 (敷石・駐車白線、AO 0.125 の下)
const OUTER_LOT_BASE_Y = 0.0014; // 外周地面 -0.018 の上、外周AO 0.008 の下
const OUTER_LOT_OVERLAY_Y = 0.0038; // 敷石・駐車白線、外周AO 0.008 の下

function rectFromBounds(minX: number, maxX: number, minZ: number, maxZ: number): LotRect2D {
  return {
    cx: (minX + maxX) * 0.5,
    cz: (minZ + maxZ) * 0.5,
    width: maxX - minX,
    depth: maxZ - minZ,
  };
}

/**
 * PHASE 5-CITY1: 全20棟の建物敷地＋ガソリンスタンド参照区画の単一メタデータ定義。
 * - 次フェーズ（5-CITY2 コンビニ/街小物、5-HOME1 主人公の自宅＆ガレージ）が手戻りゼロで
 *   位置・向き・種別・空きスペースを参照・差し替えできるよう整理した軽量レコード。
 * - すべての内側区画は歩道・街路樹・自販機・看板 (±11.5m 以内) の外側に収まり、
 *   道路・歩道・横断歩道・バス停・公園入口・AI交通/バスルートと完全非干渉。
 */
export const CITY_LOT_RECORDS: readonly CityLotRecord[] = [
  // =========================================================================
  // 1. 内側 北西ブロック (X < -12, Z < -12, baseY = 0.12)
  // =========================================================================
  {
    lotId: 'lot_nw_inakaya',
    buildingInstanceId: 'nw_inakaya_restaurant',
    district: 'commercial',
    sector: 'inner_nw',
    ...rectFromBounds(-30.6, -12.6, -33.2, -12.2),
    frontDirX: 0,
    frontDirZ: 1,
    baseY: SW_Y,
    fenceStyle: 'commercial_open',
    yardSurface: 'tile_plaza',
    buildingFootprint: rectFromBounds(-25.4, -14.6, -30.7, -13.3),
    parkingSpace: {
      ...rectFromBounds(-30.2, -25.4, -22.2, -12.4),
      stallCount: 2,
      stallAxis: 'z',
      stopperSide: -1,
    },
    approachPath: rectFromBounds(-21.6, -18.4, -13.5, -11.0),
    openYardRects: [rectFromBounds(-30.2, -25.6, -32.6, -22.6)],
    futureSlotTag: 'standard',
  },
  {
    lotId: 'lot_nw_milestone',
    buildingInstanceId: 'player_home_residence',
    district: 'residential',
    sector: 'inner_nw',
    ...rectFromBounds(-52.4, -31.2, -29.4, -12.2),
    frontDirX: 0,
    frontDirZ: 1,
    baseY: SW_Y,
    fenceStyle: 'block_fence',
    yardSurface: 'lawn',
    buildingFootprint: rectFromBounds(-51.9, -33.0, -27.5, -16.4),
    parkingSpace: {
      ...rectFromBounds(-51.9, -46.0, -16.8, -12.2),
      stallCount: 1,
      stallAxis: 'z',
      stopperSide: -1,
      skipMarkings: true,
    },
    approachPath: rectFromBounds(-41.4, -37.0, -16.4, -11.0),
    openYardRects: [
      rectFromBounds(-45.8, -41.5, -16.2, -12.5),
      rectFromBounds(-36.4, -31.8, -16.2, -12.5),
    ],
    futureSlotTag: 'home_garage_candidate',
  },

  // =========================================================================
  // 2. 内側 北東ブロック (X > +12, Z < -12, baseY = 0.12)
  // =========================================================================
  {
    lotId: 'lot_ne_house_1',
    buildingInstanceId: 'ne_japanese_house_1',
    district: 'residential',
    sector: 'inner_ne',
    ...rectFromBounds(12.4, 25.4, -24.2, -12.2),
    frontDirX: -1,
    frontDirZ: 0,
    baseY: SW_Y,
    fenceStyle: 'block_fence',
    yardSurface: 'gravel',
    buildingFootprint: rectFromBounds(14.6, 21.4, -20.9, -15.1),
    parkingSpace: {
      ...rectFromBounds(12.6, 19.6, -15.0, -12.3),
      stallCount: 1,
      stallAxis: 'x',
      stopperSide: 1,
    },
    approachPath: rectFromBounds(11.0, 15.0, -19.2, -16.8),
    gatePillar: { x: 12.55, z: -20.0, yaw: -Math.PI * 0.5 },
    openYardRects: [rectFromBounds(21.8, 25.0, -23.8, -12.8)],
    futureSlotTag: 'standard',
  },
  {
    lotId: 'lot_ne_house_2',
    buildingInstanceId: 'ne_japanese_house_2',
    district: 'residential',
    sector: 'inner_ne',
    ...rectFromBounds(12.4, 25.4, -39.6, -25.0),
    frontDirX: -1,
    frontDirZ: 0,
    baseY: SW_Y,
    fenceStyle: 'hedge',
    yardSurface: 'lawn',
    buildingFootprint: rectFromBounds(14.6, 21.4, -34.9, -29.1),
    parkingSpace: {
      ...rectFromBounds(12.4, 19.6, -39.2, -35.2),
      stallCount: 1,
      stallAxis: 'x',
      stopperSide: 1,
    },
    approachPath: rectFromBounds(11.0, 15.0, -33.2, -30.8),
    gatePillar: { x: 12.55, z: -29.9, yaw: -Math.PI * 0.5 },
    openYardRects: [rectFromBounds(21.8, 25.0, -39.0, -25.6)],
    futureSlotTag: 'standard',
  },
  {
    lotId: 'lot_ne_psx_house',
    buildingInstanceId: 'ne_psx_japanese_house_1',
    district: 'residential',
    sector: 'inner_ne',
    ...rectFromBounds(26.2, 43.2, -28.4, -12.2),
    frontDirX: 0,
    frontDirZ: 1,
    baseY: SW_Y,
    fenceStyle: 'block_fence',
    yardSurface: 'gravel',
    buildingFootprint: rectFromBounds(30.3, 37.7, -25.4, -12.6),
    parkingSpace: {
      ...rectFromBounds(38.0, 41.8, -20.2, -12.2),
      stallCount: 1,
      stallAxis: 'z',
      stopperSide: -1,
    },
    approachPath: rectFromBounds(34.2, 37.0, -13.6, -11.0),
    gatePillar: { x: 33.4, z: -12.35, yaw: 0 },
    openYardRects: [rectFromBounds(26.6, 30.0, -27.8, -13.0)],
    futureSlotTag: 'standard',
  },
  {
    lotId: 'lot_ne_tokyo_house',
    buildingInstanceId: 'ne_tokyo_house_1',
    district: 'residential',
    sector: 'inner_ne',
    ...rectFromBounds(38.4, 53.6, -50.8, -36.8),
    frontDirX: 0,
    frontDirZ: -1,
    baseY: SW_Y,
    fenceStyle: 'existing_walls',
    yardSurface: 'gravel',
    buildingFootprint: rectFromBounds(39.6, 52.4, -49.5, -38.5),
    approachPath: rectFromBounds(40.2, 43.4, -52.2, -49.2),
    openYardRects: [rectFromBounds(38.8, 53.2, -38.2, -37.0)],
    futureSlotTag: 'standard',
  },

  // =========================================================================
  // 3. 内側 南西ブロック (X < -12, Z > +12, baseY = 0.12)
  // =========================================================================
  {
    lotId: 'lot_sw_house',
    buildingInstanceId: 'sw_japanese_house',
    district: 'residential',
    sector: 'inner_sw',
    ...rectFromBounds(-25.4, -12.4, 12.2, 24.4),
    frontDirX: 1,
    frontDirZ: 0,
    baseY: SW_Y,
    fenceStyle: 'hedge',
    yardSurface: 'lawn',
    buildingFootprint: rectFromBounds(-21.4, -14.6, 15.1, 20.9),
    parkingSpace: {
      ...rectFromBounds(-19.6, -12.4, 12.3, 15.0),
      stallCount: 1,
      stallAxis: 'x',
      stopperSide: -1,
    },
    approachPath: rectFromBounds(-15.0, -11.0, 16.8, 19.2),
    gatePillar: { x: -12.55, z: 20.0, yaw: Math.PI * 0.5 },
    openYardRects: [rectFromBounds(-25.0, -21.8, 12.8, 23.8)],
    futureSlotTag: 'standard',
  },
  {
    lotId: 'lot_sw_milestone',
    buildingInstanceId: 'sw_milestone_house',
    district: 'residential',
    sector: 'inner_sw',
    ...rectFromBounds(-29.0, -12.4, 25.2, 49.6),
    frontDirX: 1,
    frontDirZ: 0,
    baseY: SW_Y,
    fenceStyle: 'block_fence',
    yardSurface: 'gravel',
    buildingFootprint: rectFromBounds(-25.0, -15.0, 28.8, 43.2),
    parkingSpace: {
      ...rectFromBounds(-22.2, -12.4, 45.4, 49.4),
      stallCount: 1,
      stallAxis: 'x',
      stopperSide: -1,
    },
    approachPath: rectFromBounds(-16.4, -11.0, 34.4, 37.6),
    gatePillar: { x: -12.55, z: 33.6, yaw: Math.PI * 0.5 },
    openYardRects: [
      rectFromBounds(-28.4, -25.4, 26.0, 48.8),
      rectFromBounds(-24.6, -13.0, 25.6, 28.6),
    ],
    futureSlotTag: 'home_garage_candidate',
  },
  {
    lotId: 'lot_sw_shoe_store',
    buildingInstanceId: 'sw_shoe_store',
    district: 'commercial',
    sector: 'inner_sw',
    ...rectFromBounds(-69.5, -30.5, 24.0, 52.0),
    frontDirX: 0,
    frontDirZ: -1,
    baseY: SW_Y,
    fenceStyle: 'commercial_open',
    yardSurface: 'asphalt_parking',
    buildingFootprint: rectFromBounds(-68.0, -47.2, 25.6, 50.4),
    parkingSpace: {
      ...rectFromBounds(-43.8, -36.0, 29.8, 46.2),
      stallCount: 3,
      stallAxis: 'x',
      stopperSide: -1,
      surfaceProvidedByGlb: true,
      surfaceYOverride: 0.141,
    },
    approachPath: rectFromBounds(-41.5, -35.5, 11.0, 25.6),
    openYardRects: [rectFromBounds(-45.5, -32.5, 12.6, 24.0)],
    futureSlotTag: 'standard',
  },

  // =========================================================================
  // 4. 内側 南東ブロック (X > +12, Z > +12, baseY = 0.12)
  // =========================================================================
  {
    lotId: 'lot_se_house',
    buildingInstanceId: 'se_japanese_house',
    district: 'residential',
    sector: 'inner_se',
    ...rectFromBounds(12.4, 25.4, 12.2, 24.8),
    frontDirX: -1,
    frontDirZ: 0,
    baseY: SW_Y,
    fenceStyle: 'block_fence',
    yardSurface: 'lawn',
    buildingFootprint: rectFromBounds(14.6, 21.4, 15.1, 20.9),
    parkingSpace: {
      ...rectFromBounds(12.4, 19.6, 21.2, 24.6),
      stallCount: 1,
      stallAxis: 'x',
      stopperSide: 1,
    },
    approachPath: rectFromBounds(11.0, 15.0, 16.8, 19.2),
    gatePillar: { x: 12.55, z: 16.0, yaw: -Math.PI * 0.5 },
    openYardRects: [rectFromBounds(21.8, 25.0, 12.8, 24.2)],
    futureSlotTag: 'standard',
  },
  {
    lotId: 'lot_se_psx_house',
    buildingInstanceId: 'se_psx_japanese_house',
    district: 'residential',
    sector: 'inner_se',
    ...rectFromBounds(26.2, 43.2, 12.2, 29.4),
    frontDirX: 0,
    frontDirZ: -1,
    baseY: SW_Y,
    fenceStyle: 'hedge',
    yardSurface: 'gravel',
    buildingFootprint: rectFromBounds(30.3, 37.7, 13.6, 26.4),
    parkingSpace: {
      ...rectFromBounds(26.4, 30.2, 12.2, 20.2),
      stallCount: 1,
      stallAxis: 'z',
      stopperSide: 1,
    },
    approachPath: rectFromBounds(31.0, 33.8, 11.0, 14.0),
    gatePillar: { x: 34.6, z: 12.35, yaw: Math.PI },
    openYardRects: [rectFromBounds(38.0, 42.8, 13.0, 28.8)],
    futureSlotTag: 'konbini_candidate',
  },
  {
    lotId: 'lot_se_tokyo_house',
    buildingInstanceId: 'se_tokyo_house',
    district: 'residential',
    sector: 'inner_se',
    ...rectFromBounds(38.4, 53.6, 38.8, 52.8),
    frontDirX: 0,
    frontDirZ: 1,
    baseY: SW_Y,
    fenceStyle: 'existing_walls',
    yardSurface: 'gravel',
    buildingFootprint: rectFromBounds(39.6, 52.4, 40.5, 51.5),
    approachPath: rectFromBounds(48.6, 51.8, 51.2, 54.2),
    openYardRects: [rectFromBounds(38.8, 53.2, 39.0, 40.3)],
    futureSlotTag: 'standard',
  },

  // =========================================================================
  // 5. 外周エリア 8棟 (baseY = 0.00 / ext_sw_shoe_store 0.02)
  // =========================================================================
  {
    lotId: 'lot_ext_nw_milestone',
    buildingInstanceId: 'ext_nw_milestone_house',
    district: 'residential',
    sector: 'outer_nw',
    ...rectFromBounds(-44.6, -21.6, -114.6, -93.8),
    frontDirX: 0,
    frontDirZ: -1,
    baseY: 0,
    fenceStyle: 'block_fence',
    yardSurface: 'lawn',
    buildingFootprint: rectFromBounds(-41.2, -26.8, -107.0, -97.0),
    parkingSpace: {
      ...rectFromBounds(-26.4, -22.0, -114.6, -105.0),
      stallCount: 1,
      stallAxis: 'z',
      stopperSide: 1,
    },
    approachPath: rectFromBounds(-36.4, -33.2, -122.4, -106.5),
    gatePillar: { x: -37.2, z: -114.45, yaw: Math.PI },
    openYardRects: [rectFromBounds(-44.0, -22.2, -96.6, -94.2)],
    futureSlotTag: 'standard',
  },
  {
    lotId: 'lot_ext_nw_inakaya',
    buildingInstanceId: 'ext_nw_inakaya',
    district: 'roadside_commercial',
    sector: 'outer_nw',
    ...rectFromBounds(-79.6, -55.4, -113.6, -89.8),
    frontDirX: 0,
    frontDirZ: 1,
    baseY: 0,
    fenceStyle: 'commercial_open',
    yardSurface: 'tile_plaza',
    buildingFootprint: rectFromBounds(-69.4, -58.6, -110.7, -93.3),
    parkingSpace: {
      ...rectFromBounds(-79.0, -70.4, -108.4, -91.2),
      stallCount: 3,
      stallAxis: 'x',
      stopperSide: -1,
    },
    approachPath: rectFromBounds(-65.8, -62.2, -94.0, -88.4),
    openYardRects: [rectFromBounds(-79.0, -56.0, -113.2, -111.0)],
    futureSlotTag: 'standard',
  },
  {
    lotId: 'lot_ext_w_north_house',
    buildingInstanceId: 'ext_w_north_house',
    district: 'residential',
    sector: 'outer_w',
    ...rectFromBounds(-112.0, -94.4, -49.4, -33.6),
    frontDirX: 1,
    frontDirZ: 0,
    baseY: 0,
    fenceStyle: 'block_fence',
    yardSurface: 'gravel',
    buildingFootprint: rectFromBounds(-105.5, -98.5, -45.0, -39.0),
    parkingSpace: {
      ...rectFromBounds(-102.6, -94.6, -38.6, -34.2),
      stallCount: 1,
      stallAxis: 'x',
      stopperSide: -1,
    },
    approachPath: rectFromBounds(-99.0, -92.0, -43.4, -40.6),
    gatePillar: { x: -94.55, z: -44.2, yaw: Math.PI * 0.5 },
    openYardRects: [rectFromBounds(-111.5, -106.0, -48.8, -34.2)],
    futureSlotTag: 'standard',
  },
  {
    lotId: 'lot_ext_w_south_psx',
    buildingInstanceId: 'ext_w_south_psx_house',
    district: 'residential',
    sector: 'outer_w',
    ...rectFromBounds(-113.0, -91.8, 33.6, 51.4),
    frontDirX: 1,
    frontDirZ: 0,
    baseY: 0,
    fenceStyle: 'hedge',
    yardSurface: 'lawn',
    buildingFootprint: rectFromBounds(-108.5, -95.5, 38.2, 45.8),
    parkingSpace: {
      ...rectFromBounds(-100.2, -92.0, 34.0, 38.0),
      stallCount: 1,
      stallAxis: 'x',
      stopperSide: -1,
    },
    approachPath: rectFromBounds(-96.0, -90.0, 42.0, 44.8),
    gatePillar: { x: -91.95, z: 45.6, yaw: Math.PI * 0.5 },
    openYardRects: [rectFromBounds(-112.4, -92.4, 46.2, 50.8)],
    futureSlotTag: 'standard',
  },
  {
    lotId: 'lot_ext_e_north_house',
    buildingInstanceId: 'ext_e_north_house',
    district: 'residential',
    sector: 'outer_e',
    ...rectFromBounds(94.4, 112.0, -48.2, -31.6),
    frontDirX: -1,
    frontDirZ: 0,
    baseY: 0,
    fenceStyle: 'block_fence',
    yardSurface: 'lawn',
    buildingFootprint: rectFromBounds(98.5, 105.5, -43.0, -37.0),
    parkingSpace: {
      ...rectFromBounds(94.6, 102.6, -47.8, -43.4),
      stallCount: 1,
      stallAxis: 'x',
      stopperSide: 1,
    },
    approachPath: rectFromBounds(92.0, 99.0, -41.4, -38.6),
    gatePillar: { x: 94.55, z: -37.8, yaw: -Math.PI * 0.5 },
    openYardRects: [rectFromBounds(106.0, 111.5, -47.6, -32.2)],
    futureSlotTag: 'standard',
  },
  {
    lotId: 'lot_ext_e_south_milestone',
    buildingInstanceId: 'ext_e_south_milestone_house',
    district: 'residential',
    sector: 'outer_e',
    ...rectFromBounds(93.0, 112.6, 31.0, 54.6),
    frontDirX: -1,
    frontDirZ: 0,
    baseY: 0,
    fenceStyle: 'block_fence',
    yardSurface: 'gravel',
    buildingFootprint: rectFromBounds(97.0, 107.0, 34.8, 49.2),
    parkingSpace: {
      ...rectFromBounds(93.2, 103.2, 49.8, 54.0),
      stallCount: 1,
      stallAxis: 'x',
      stopperSide: 1,
    },
    approachPath: rectFromBounds(91.0, 97.6, 40.4, 43.6),
    gatePillar: { x: 93.15, z: 39.6, yaw: -Math.PI * 0.5 },
    openYardRects: [rectFromBounds(107.4, 112.0, 31.6, 54.0)],
    futureSlotTag: 'standard',
  },
  {
    lotId: 'lot_ext_sw_shoe_store',
    buildingInstanceId: 'ext_sw_shoe_store',
    district: 'roadside_commercial',
    sector: 'outer_sw',
    ...rectFromBounds(-80.0, -55.6, 86.6, 118.4),
    frontDirX: 0,
    frontDirZ: 1,
    baseY: 0,
    fenceStyle: 'commercial_open',
    yardSurface: 'asphalt_parking',
    buildingFootprint: rectFromBounds(-77.0, -59.0, 89.0, 104.2),
    parkingSpace: {
      ...rectFromBounds(-75.2, -60.8, 106.6, 113.0),
      stallCount: 3,
      stallAxis: 'z',
      stopperSide: -1,
      surfaceProvidedByGlb: true,
      surfaceYOverride: 0.021,
    },
    approachPath: rectFromBounds(-72.0, -64.0, 115.0, 122.4),
    openYardRects: [rectFromBounds(-79.6, -56.0, 115.2, 118.4)],
    futureSlotTag: 'standard',
  },
  {
    lotId: 'lot_ext_se_psx',
    buildingInstanceId: 'ext_se_psx_house',
    district: 'residential',
    sector: 'outer_se',
    ...rectFromBounds(59.0, 79.6, 91.6, 115.6),
    frontDirX: 0,
    frontDirZ: 1,
    baseY: 0,
    fenceStyle: 'block_fence',
    yardSurface: 'lawn',
    buildingFootprint: rectFromBounds(64.2, 71.8, 95.5, 108.5),
    parkingSpace: {
      ...rectFromBounds(72.4, 79.0, 104.2, 115.6),
      stallCount: 2,
      stallAxis: 'z',
      stopperSide: -1,
    },
    approachPath: rectFromBounds(68.2, 71.4, 108.4, 122.4),
    gatePillar: { x: 67.4, z: 115.45, yaw: 0 },
    openYardRects: [rectFromBounds(59.6, 63.8, 92.2, 115.0)],
    futureSlotTag: 'konbini_candidate',
  },

  // =========================================================================
  // 6. 参照区画：外周西ガソリンスタンド (g2GlbEnhancements.ts)
  // =========================================================================
  {
    lotId: 'lot_ext_w_gas_station',
    buildingInstanceId: 'g2_gas_station',
    district: 'roadside_commercial',
    sector: 'outer_w',
    ...rectFromBounds(-121.0, -82.0, -93.0, -59.0),
    frontDirX: -1,
    frontDirZ: 0,
    baseY: 0,
    fenceStyle: 'existing_walls',
    yardSurface: 'asphalt_parking',
    buildingFootprint: rectFromBounds(-98.0, -88.0, -86.0, -66.0),
    openYardRects: [rectFromBounds(-120.0, -98.5, -92.0, -60.0)],
    futureSlotTag: 'standard',
  },

  // =========================================================================
  // 7. PHASE 5-CITY2: 大通り沿い商業コンビニ2区画（japaneseLandmarks.ts）
  //    前面駐車場＆歩道出入口を全面開放し、車・徒歩で自然に出入り可能
  // =========================================================================
  {
    lotId: 'lot_nw_konbini',
    buildingInstanceId: 'city2_konbini_north',
    district: 'commercial',
    sector: 'inner_nw',
    ...rectFromBounds(-36.4, -12.4, -64.4, -51.6),
    frontDirX: 1,
    frontDirZ: 0,
    baseY: SW_Y,
    fenceStyle: 'commercial_open',
    yardSurface: 'asphalt_parking',
    buildingFootprint: rectFromBounds(-35.7, -18.0, -62.3, -53.7),
    parkingSpace: {
      ...rectFromBounds(-17.8, -12.6, -63.4, -52.6),
      stallCount: 3,
      stallAxis: 'x',
      stopperSide: -1,
    },
    approachPath: rectFromBounds(-18.0, -11.0, -59.5, -56.5),
    openYardRects: [rectFromBounds(-17.8, -12.6, -64.0, -52.0)],
    futureSlotTag: 'standard',
  },
  {
    lotId: 'lot_se_konbini',
    buildingInstanceId: 'city2_konbini_south',
    district: 'commercial',
    sector: 'inner_se',
    ...rectFromBounds(12.4, 36.4, 63.1, 75.9),
    frontDirX: -1,
    frontDirZ: 0,
    baseY: SW_Y,
    fenceStyle: 'commercial_open',
    yardSurface: 'asphalt_parking',
    buildingFootprint: rectFromBounds(18.0, 35.7, 65.2, 73.8),
    parkingSpace: {
      ...rectFromBounds(12.6, 17.8, 64.1, 74.9),
      stallCount: 3,
      stallAxis: 'x',
      stopperSide: 1,
    },
    approachPath: rectFromBounds(11.0, 18.0, 68.0, 71.0),
    openYardRects: [rectFromBounds(12.6, 17.8, 63.5, 75.5)],
    futureSlotTag: 'standard',
  },
];

// ---------------------------------------------------------------------------
// 日本らしい歩道縁ガードパイプ配置（商業・駅前・大通り危険縁のみ・全動線/横断歩道/バス停/駐車場完全開口）
// ---------------------------------------------------------------------------
const PEDESTRIAN_GUARD_PIPES: readonly GuardPipeRunDef[] = [
  // 駅前広場北縁の歩道段差ガード（東西端のみ、中央 x∈[-26, +26] の歩行者動線＆大通りは完全開放）
  { id: 'lot_gpipe_plaza_nw', x0: -43.0, z0: 80.5, x1: -34.0, z1: 80.5, baseY: 0 },
  { id: 'lot_gpipe_plaza_ne', x0: 35.0, z0: 80.5, x1: 43.0, z1: 80.5, baseY: 0 },
  // 内側商業区画の歩道コーナー補助ガードパイプ（信号交差点・横断歩道 ±14.5m・自販機・看板から十分離隔）
  { id: 'lot_gpipe_nw_corner', x0: -24.5, z0: -6.35, x1: -15.5, z1: -6.35, baseY: SW_Y },
  { id: 'lot_gpipe_sw_store_e', x0: -30.5, z0: 25.0, x1: -30.5, z1: 31.0, baseY: SW_Y },
  { id: 'lot_gpipe_sw_store_s', x0: -30.5, z0: 44.0, x1: -30.5, z1: 51.0, baseY: SW_Y },
  // 外周商業店舗の駐車場側縁ガードパイプ（出入口は完全開放）
  { id: 'lot_gpipe_ext_inakaya_e', x0: -55.4, z0: -112.0, x1: -55.4, z1: -92.0, baseY: 0 },
  { id: 'lot_gpipe_ext_shoe_w', x0: -80.0, z0: 105.0, x1: -80.0, z1: 117.0, baseY: 0 },
  { id: 'lot_gpipe_ext_shoe_e', x0: -55.6, z0: 105.0, x1: -55.6, z1: 117.0, baseY: 0 },
];

// ---------------------------------------------------------------------------
// 商業駐車場ポール配置（出入口・走行レーンを塞がない角・区画端のみ）
// ---------------------------------------------------------------------------
const COMMERCIAL_PARKING_POLES: readonly ParkingPoleDef[] = [
  // nw_inakaya 駐車場コーナー
  { id: 'lot_ppole_inakaya_1', x: -30.3, z: -12.4, baseY: SW_Y },
  { id: 'lot_ppole_inakaya_2', x: -30.3, z: -22.4, baseY: SW_Y },
  { id: 'lot_ppole_inakaya_3', x: -25.3, z: -22.4, baseY: SW_Y },
  // sw_shoe_store 駐車場アプローチ端
  { id: 'lot_ppole_swshoe_1', x: -45.5, z: 24.4, baseY: SW_Y },
  { id: 'lot_ppole_swshoe_2', x: -32.2, z: 24.4, baseY: SW_Y },
  { id: 'lot_ppole_swshoe_3', x: -45.5, z: 51.4, baseY: SW_Y },
  { id: 'lot_ppole_swshoe_4', x: -32.2, z: 51.4, baseY: SW_Y },
  // ext_nw_inakaya 駐車場入口両脇
  { id: 'lot_ppole_extina_1', x: -79.4, z: -90.2, baseY: 0 },
  { id: 'lot_ppole_extina_2', x: -70.0, z: -90.2, baseY: 0 },
  { id: 'lot_ppole_extina_3', x: -79.4, z: -109.0, baseY: 0 },
  // ext_sw_shoe_store 駐車場入口両脇
  { id: 'lot_ppole_extshoe_1', x: -76.0, z: 117.6, baseY: 0 },
  { id: 'lot_ppole_extshoe_2', x: -60.0, z: 117.6, baseY: 0 },
];

// ---------------------------------------------------------------------------
// 境界外構セグメント自動構築（玄関アプローチ・駐車場出入口・前面歩道は必ず開口）
// ---------------------------------------------------------------------------
function buildLotBoundarySegments(lots: readonly CityLotRecord[]): WallSegmentDef[] {
  const segs: WallSegmentDef[] = [];

  for (const lot of lots) {
    if (lot.fenceStyle === 'existing_walls') continue;

    const minX = lot.cx - lot.width * 0.5;
    const maxX = lot.cx + lot.width * 0.5;
    const minZ = lot.cz - lot.depth * 0.5;
    const maxZ = lot.cz + lot.depth * 0.5;
    const baseY = lot.baseY;

    if (lot.fenceStyle === 'commercial_open') {
      // 商業区画は前面・駐車場出入口を全面開放し、背面（および安全な側面）のみ低背ブロック塀または生垣
      if (lot.lotId === 'lot_nw_inakaya') {
        segs.push(
          { id: `${lot.lotId}_w_n`, x0: minX, z0: minZ, x1: maxX, z1: minZ, baseY, kind: 'block_low' },
          { id: `${lot.lotId}_w_w`, x0: minX, z0: minZ, x1: minX, z1: -23.0, baseY, kind: 'hedge' },
        );
      } else if (lot.lotId === 'lot_ext_nw_inakaya') {
        segs.push(
          { id: `${lot.lotId}_w_n`, x0: minX, z0: minZ, x1: maxX, z1: minZ, baseY, kind: 'block_low' },
          { id: `${lot.lotId}_w_w`, x0: minX, z0: minZ, x1: minX, z1: -91.5, baseY, kind: 'hedge' },
        );
      } else if (lot.lotId === 'lot_sw_shoe_store') {
        segs.push(
          { id: `${lot.lotId}_w_w`, x0: minX, z0: minZ, x1: minX, z1: maxZ, baseY, kind: 'block_low' },
          { id: `${lot.lotId}_w_s`, x0: minX, z0: maxZ, x1: -46.0, z1: maxZ, baseY, kind: 'hedge' },
        );
      } else if (lot.lotId === 'lot_ext_sw_shoe_store') {
        segs.push(
          { id: `${lot.lotId}_w_n`, x0: minX, z0: minZ, x1: maxX, z1: minZ, baseY, kind: 'block_low' },
        );
      } else if (lot.lotId === 'lot_nw_konbini') {
        // PHASE 5-CITY2 コンビニ北: 背面 (西) のみ低背ブロック塀、前面駐車場＆南北アプローチ全面開放
        segs.push(
          { id: `${lot.lotId}_w_w`, x0: minX, z0: minZ, x1: minX, z1: maxZ, baseY, kind: 'block_low' },
        );
      } else if (lot.lotId === 'lot_se_konbini') {
        // PHASE 5-CITY2 コンビニ南: 背面 (東) のみ低背ブロック塀、前面駐車場＆南北アプローチ全面開放
        segs.push(
          { id: `${lot.lotId}_w_e`, x0: maxX, z0: minZ, x1: maxX, z1: maxZ, baseY, kind: 'block_low' },
        );
      }
      continue;
    }

    // 住宅区画: 背面・両側面を囲み、正面側は玄関アプローチ＆駐車場出入口を完全に開口した袖塀のみ配置
    const primaryKind: 'block_fence' | 'hedge' =
      lot.fenceStyle === 'hedge' ? 'hedge' : 'block_fence';
    const sideKind: 'block_fence' | 'block_low' | 'hedge' =
      lot.fenceStyle === 'hedge' ? 'hedge' : 'block_fence';

    const pushEdgeWithOpenings = (
      edgeTag: string,
      isHorizontal: boolean,
      fixedCoord: number,
      start: number,
      end: number,
      kind: 'block_fence' | 'block_low' | 'hedge',
      openings: ReadonlyArray<readonly [number, number]>,
    ): void => {
      // 開口区間を差し引いて有効な塀区間のみ生成
      let intervals: Array<[number, number]> = [[start, end]];
      for (const [o0, o1] of openings) {
        const next: Array<[number, number]> = [];
        for (const [a, b] of intervals) {
          if (o1 <= a || o0 >= b) {
            next.push([a, b]);
          } else {
            if (o0 > a + 0.05) next.push([a, o0]);
            if (o1 < b - 0.05) next.push([o1, b]);
          }
        }
        intervals = next;
      }

      let idx = 0;
      for (const [a, b] of intervals) {
        if (b - a < 1.2) continue;
        segs.push({
          id: `${lot.lotId}_${edgeTag}_${idx}`,
          x0: isHorizontal ? a : fixedCoord,
          z0: isHorizontal ? fixedCoord : a,
          x1: isHorizontal ? b : fixedCoord,
          z1: isHorizontal ? fixedCoord : b,
          baseY,
          kind,
        });
        idx += 1;
      }
    };

    // 各辺に掛かる駐車場・玄関アプローチ開口区間（余裕 +0.55m）を自動計算
    const getOpeningsAlongEdge = (
      isHorizontal: boolean,
      fixedCoord: number,
    ): Array<[number, number]> => {
      const opens: Array<[number, number]> = [];
      const pad = 0.55;
      const checkRect = (r: LotRect2D | undefined) => {
        if (!r) return;
        const rMinX = r.cx - r.width * 0.5;
        const rMaxX = r.cx + r.width * 0.5;
        const rMinZ = r.cz - r.depth * 0.5;
        const rMaxZ = r.cz + r.depth * 0.5;
        if (isHorizontal) {
          if (fixedCoord >= rMinZ - 0.8 && fixedCoord <= rMaxZ + 0.8) {
            opens.push([rMinX - pad, rMaxX + pad]);
          }
        } else {
          if (fixedCoord >= rMinX - 0.8 && fixedCoord <= rMaxX + 0.8) {
            opens.push([rMinZ - pad, rMaxZ + pad]);
          }
        }
      };
      checkRect(lot.parkingSpace);
      checkRect(lot.approachPath);
      if (lot.gatePillar) {
        if (isHorizontal && Math.abs(lot.gatePillar.z - fixedCoord) < 0.8) {
          opens.push([lot.gatePillar.x - 0.45, lot.gatePillar.x + 0.45]);
        } else if (!isHorizontal && Math.abs(lot.gatePillar.x - fixedCoord) < 0.8) {
          opens.push([lot.gatePillar.z - 0.45, lot.gatePillar.z + 0.45]);
        }
      }
      return opens;
    };

    const isFrontN = lot.frontDirZ < -0.5;
    const isFrontS = lot.frontDirZ > 0.5;
    const isFrontW = lot.frontDirX < -0.5;
    const isFrontE = lot.frontDirX > 0.5;

    // 北辺 (z = minZ)
    pushEdgeWithOpenings(
      'n',
      true,
      minZ,
      minX,
      maxX,
      isFrontN ? 'block_low' : primaryKind,
      getOpeningsAlongEdge(true, minZ),
    );
    // 南辺 (z = maxZ)
    pushEdgeWithOpenings(
      's',
      true,
      maxZ,
      minX,
      maxX,
      isFrontS ? 'block_low' : primaryKind,
      getOpeningsAlongEdge(true, maxZ),
    );
    // 西辺 (x = minX)
    pushEdgeWithOpenings(
      'w',
      false,
      minX,
      minZ,
      maxZ,
      isFrontW ? 'block_low' : sideKind,
      getOpeningsAlongEdge(false, minX),
    );
    // 東辺 (x = maxX)
    pushEdgeWithOpenings(
      'e',
      false,
      maxX,
      minZ,
      maxZ,
      isFrontE ? 'block_low' : sideKind,
      getOpeningsAlongEdge(false, maxX),
    );
  }

  return segs;
}

// ---------------------------------------------------------------------------
// InstancedMesh ヘルパー：フラスタムカリング対応バウンディング更新 & castShadow=false 徹底
// ---------------------------------------------------------------------------
function finalizeInstancedMesh(
  inst: THREE.InstancedMesh,
  count: number,
  receiveShadow: boolean,
): void {
  inst.count = count;
  inst.castShadow = false;
  inst.receiveShadow = receiveShadow;
  inst.instanceMatrix.needsUpdate = true;
  if (count > 0) {
    inst.computeBoundingBox();
    inst.computeBoundingSphere();
    inst.frustumCulled = true;
  } else {
    inst.visible = false;
  }
}

/**
 * 矩形領域を指定モジュール幅でタイル分割し、テクスチャ引き伸ばしなしで InstancedMesh 行列群を追加する。
 */
function appendTiledQuadMatrices(
  out: THREE.Matrix4[],
  rect: LotRect2D,
  y: number,
  moduleSize: number,
  dummy: THREE.Object3D,
): void {
  const cols = Math.max(1, Math.round(rect.width / moduleSize));
  const rows = Math.max(1, Math.round(rect.depth / moduleSize));
  const tileW = rect.width / cols;
  const tileD = rect.depth / rows;
  const startX = rect.cx - rect.width * 0.5 + tileW * 0.5;
  const startZ = rect.cz - rect.depth * 0.5 + tileD * 0.5;

  for (let ix = 0; ix < cols; ix += 1) {
    const x = startX + ix * tileW;
    for (let iz = 0; iz < rows; iz += 1) {
      const z = startZ + iz * tileD;
      dummy.position.set(x, y, z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(tileW, 1, tileD);
      dummy.updateMatrix();
      out.push(dummy.matrix.clone());
    }
  }
}

// ---------------------------------------------------------------------------
// メイン構築関数
// ---------------------------------------------------------------------------

/**
 * PHASE 5-CITY1: 日本らしい敷地ベース舗装・境界外構（CBブロック塀＋アルミ縦格子フェンス・生垣・門柱・
 * 駐車場白線＆車止めブロック＆ポール・歩道ガードパイプ）を InstancedMesh で一括構築する。
 *
 * M1 iPad Air (8GB / 60FPS) 設計:
 * - 新規メッシュ/InstancedMesh は 100% castShadow = false
 * - 256px 軽量手続き型 CanvasTexture × 6枚（ミップ込み約 2.0MB）＋ 5-G4a/5-G4c 共有法線/粗さ再利用
 * - 全 InstancedMesh で computeBoundingBox/Sphere を実行しフラスタムカリング有効化
 * - 塀・フェンス・生垣・門柱・ガードパイプ・駐車場ポールは薄い静的 OBB を CollisionWorld へ登録
 *   （PedestrianSpatialGrid と自動同期）、舗装・駐車白線・車止めブロックは非衝突でスタックゼロ
 */
export function buildCityLotExteriors(
  scene: THREE.Scene,
  collisionWorld: CollisionWorld,
  maxAnisotropy: number,
  options: CityLotExteriorsOptions = {},
): CityLotExteriorsHandle {
  const root = new THREE.Group();
  root.name = 'Phase5City1LotExteriors';
  scene.add(root);

  const aniso = Math.min(4, Math.max(1, maxAnisotropy));
  const sharedPbr = options.sharedPbr;

  const ownedGeos: THREE.BufferGeometry[] = [];
  const ownedMats: THREE.Material[] = [];
  const ownedTexs: THREE.Texture[] = [];
  const ownedInsts: THREE.InstancedMesh[] = [];
  const colliderIds: string[] = [];
  const wettableMats: THREE.MeshStandardMaterial[] = [];
  const vegetationMats: THREE.MeshStandardMaterial[] = [];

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
  const addCollider = (
    id: string,
    cx: number,
    cz: number,
    width: number,
    depth: number,
    rotationY: number,
    minY: number,
    maxY: number,
  ): void => {
    collisionWorld.upsertCollider(id, cx, cz, width, depth, rotationY, minY, maxY);
    colliderIds.push(id);
  };

  // =========================================================================
  // 1. 共有 256px 手続き型テクスチャ（計 6 枚 ≒ 2.00 MB w/ Mips）＆軽量 PBR マテリアル
  // =========================================================================
  const domaTex = trackTex(createDomaConcreteTexture(aniso));
  const gravelTex = trackTex(createGravelYardTexture(aniso));
  const lawnTex = trackTex(createYardLawnTexture(aniso));
  const tileTex = trackTex(createCommercialTileTexture(aniso));
  const blockWallTex = trackTex(createBlockWallTexture(aniso));
  const hedgeTex = trackTex(createHedgeFoliageTexture(aniso));

  const domaMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: domaTex,
      normalMap: sharedPbr?.archConcreteNormalMap ?? null,
      normalScale: new THREE.Vector2(0.32, 0.32),
      roughnessMap: sharedPbr?.groundSurfaceRoughnessMap ?? null,
      roughness: 0.88,
      metalness: 0.03,
      envMapIntensity: 0.80,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
      fog: true,
    }),
  );
  wettableMats.push(domaMat);

  const gravelMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: gravelTex,
      normalMap: sharedPbr?.archConcreteNormalMap ?? null,
      normalScale: new THREE.Vector2(0.52, 0.52),
      roughnessMap: sharedPbr?.groundSurfaceRoughnessMap ?? null,
      roughness: 0.95,
      metalness: 0.02,
      envMapIntensity: 0.76,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
      fog: true,
    }),
  );
  wettableMats.push(gravelMat);

  const lawnMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: lawnTex,
      normalMap: sharedPbr?.archConcreteNormalMap ?? null,
      normalScale: new THREE.Vector2(0.42, 0.42),
      roughness: 0.92,
      metalness: 0.0,
      envMapIntensity: 0.76,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
      fog: true,
    }),
  );
  vegetationMats.push(lawnMat);

  const tileMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: tileTex,
      normalMap: sharedPbr?.archConcreteNormalMap ?? null,
      normalScale: new THREE.Vector2(0.36, 0.36),
      roughnessMap: sharedPbr?.groundSurfaceRoughnessMap ?? null,
      roughness: 0.84,
      metalness: 0.04,
      envMapIntensity: 0.82,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      fog: true,
    }),
  );
  wettableMats.push(tileMat);

  const asphaltParkingMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x3b3f46,
      map: options.asphaltMaterial?.map ?? null,
      normalMap: sharedPbr?.archConcreteNormalMap ?? null,
      normalScale: new THREE.Vector2(0.38, 0.38),
      roughnessMap: sharedPbr?.groundSurfaceRoughnessMap ?? null,
      roughness: 0.90,
      metalness: 0.04,
      envMapIntensity: 0.80,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
      fog: true,
    }),
  );
  wettableMats.push(asphaltParkingMat);

  const blockWallMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: blockWallTex,
      normalMap: sharedPbr?.archConcreteNormalMap ?? null,
      normalScale: new THREE.Vector2(0.46, 0.46),
      roughnessMap: sharedPbr?.groundSurfaceRoughnessMap ?? null,
      roughness: 0.91,
      metalness: 0.03,
      envMapIntensity: 0.78,
      fog: true,
    }),
  );
  wettableMats.push(blockWallMat);

  const metalFenceMat = trackMat(
    applySharedMetalPbr(
      new THREE.MeshStandardMaterial({
        color: 0x3d434a,
        roughness: sharedPbr ? 0.88 : 0.44,
        metalness: 0.68,
        fog: true,
      }),
      sharedPbr,
      0.34,
      0.86,
    ),
  );

  const hedgeMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: hedgeTex,
      normalMap: sharedPbr?.archConcreteNormalMap ?? null,
      normalScale: new THREE.Vector2(0.60, 0.60),
      roughness: 0.89,
      metalness: 0.0,
      envMapIntensity: 0.78,
      fog: true,
    }),
  );
  vegetationMats.push(hedgeMat);

  const gatePillarMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd2cec6,
      map: blockWallTex,
      normalMap: sharedPbr?.archConcreteNormalMap ?? null,
      normalScale: new THREE.Vector2(0.35, 0.35),
      roughnessMap: sharedPbr?.groundSurfaceRoughnessMap ?? null,
      roughness: 0.82,
      metalness: 0.08,
      envMapIntensity: 0.82,
      fog: true,
    }),
  );
  wettableMats.push(gatePillarMat);

  const gateLampMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf4eee0,
      emissive: new THREE.Color(0x000000),
      emissiveIntensity: 0,
      roughness: 0.25,
      metalness: 0.05,
      fog: true,
    }),
  );

  const guardPipeMat = trackMat(
    applySharedMetalPbr(
      new THREE.MeshStandardMaterial({
        color: 0xe6eaef,
        roughness: sharedPbr ? 0.82 : 0.34,
        metalness: 0.52,
        fog: true,
      }),
      sharedPbr,
      0.24,
      0.86,
    ),
  );

  const parkingLineMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf4f5f0,
      map: sharedPbr?.roadMarkingMap ?? null,
      roughnessMap: sharedPbr?.roadMarkingRoughnessMap ?? null,
      roughness: sharedPbr ? 1.0 : 0.68,
      metalness: 0.02,
      envMapIntensity: 0.82,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      fog: true,
    }),
  );

  const wheelStopMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xc8c7c0,
      map: sharedPbr?.curbColorMap ?? null,
      normalMap: sharedPbr?.archConcreteNormalMap ?? null,
      normalScale: new THREE.Vector2(0.36, 0.36),
      roughnessMap: sharedPbr?.groundSurfaceRoughnessMap ?? null,
      roughness: 0.88,
      metalness: 0.03,
      envMapIntensity: 0.80,
      fog: true,
    }),
  );
  wettableMats.push(wheelStopMat);

  const parkingPoleMat = trackMat(
    applySharedMetalPbr(
      new THREE.MeshStandardMaterial({
        color: 0xd8dce2,
        roughness: sharedPbr ? 0.86 : 0.36,
        metalness: 0.64,
        fog: true,
      }),
      sharedPbr,
      0.28,
      0.86,
    ),
  );

  // =========================================================================
  // 2. 各敷地のベース舗装・駐車枠・敷石アプローチ・白線・車止め行列を収集
  // =========================================================================
  const domaMatrices: THREE.Matrix4[] = [];
  const gravelMatrices: THREE.Matrix4[] = [];
  const lawnMatrices: THREE.Matrix4[] = [];
  const tileMatrices: THREE.Matrix4[] = [];
  const tileColors: number[] = [];
  const asphaltMatrices: THREE.Matrix4[] = [];
  const lineMatrices: THREE.Matrix4[] = [];
  const wheelStopMatrices: THREE.Matrix4[] = [];

  const dummy = new THREE.Object3D();

  for (const lot of CITY_LOT_RECORDS) {
    if (lot.lotId === 'lot_ext_w_gas_station') continue;

    const baseLayerY = lot.baseY > 0.05 ? INNER_LOT_BASE_Y : OUTER_LOT_BASE_Y;
    const overlayY = lot.baseY > 0.05 ? INNER_LOT_OVERLAY_Y : OUTER_LOT_OVERLAY_Y;

    // 2-A. 敷地全体ベース舗装（既存GLBの駐車場スラブが全面を覆う店舗は外縁エプロンのみ）
    const lotRect: LotRect2D = {
      cx: lot.cx,
      cz: lot.cz,
      width: lot.width,
      depth: lot.depth,
    };

    if (lot.yardSurface === 'gravel') {
      appendTiledQuadMatrices(gravelMatrices, lotRect, baseLayerY, 4.0, dummy);
    } else if (lot.yardSurface === 'lawn') {
      appendTiledQuadMatrices(lawnMatrices, lotRect, baseLayerY, 4.0, dummy);
    } else if (lot.yardSurface === 'tile_plaza') {
      const prevCount = tileMatrices.length;
      appendTiledQuadMatrices(tileMatrices, lotRect, baseLayerY, 3.6, dummy);
      for (let k = prevCount; k < tileMatrices.length; k += 1) {
        tileColors.push(0xd5d2ca);
      }
    } else if (lot.yardSurface === 'asphalt_parking') {
      if (lot.lotId === 'lot_sw_shoe_store') {
        // sw_shoe_store 北側の歩道接続アプローチ帯のみ舗装（店舗GLBの駐車場本体とは非重複）
        appendTiledQuadMatrices(
          asphaltMatrices,
          rectFromBounds(-46.5, -31.0, 12.2, 25.4),
          baseLayerY,
          4.0,
          dummy,
        );
      } else if (lot.lotId === 'lot_ext_sw_shoe_store') {
        // ext_sw_shoe_store 南側の外周道路接続アプローチ帯
        appendTiledQuadMatrices(
          asphaltMatrices,
          rectFromBounds(-78.0, -58.0, 114.6, 122.4),
          baseLayerY,
          4.0,
          dummy,
        );
      } else {
        appendTiledQuadMatrices(asphaltMatrices, lotRect, baseLayerY, 4.5, dummy);
      }
    }

    // 2-B. 玄関アプローチ（敷石タイル：歩道境界〜玄関先を自然に接続）
    if (lot.approachPath) {
      const ap = lot.approachPath;
      const isCommercial = lot.district !== 'residential';
      const prevCount = tileMatrices.length;
      appendTiledQuadMatrices(
        tileMatrices,
        ap,
        overlayY,
        isCommercial ? 2.4 : 1.5,
        dummy,
      );
      const col = isCommercial ? 0xdad6ce : 0xe4dfd3;
      for (let k = prevCount; k < tileMatrices.length; k += 1) {
        tileColors.push(col);
      }
    }

    // 2-C. 駐車場土間コンクリート／アスファルト＋白線＋車止めブロック（非衝突）
    if (lot.parkingSpace) {
      const pk = lot.parkingSpace;
      const parkLineY =
        pk.surfaceYOverride !== undefined ? pk.surfaceYOverride + 0.004 : overlayY + 0.0008;
      const stopBaseY =
        pk.surfaceYOverride !== undefined ? pk.surfaceYOverride : lot.baseY;

      if (!pk.surfaceProvidedByGlb) {
        const parkSurfaceY = baseLayerY + 0.0012;
        if (lot.district === 'residential') {
          // 住宅区画：刷毛引き土間コンクリート
          appendTiledQuadMatrices(domaMatrices, pk, parkSurfaceY, 3.4, dummy);
        } else {
          // 商業区画：アスファルト駐車場ベース
          appendTiledQuadMatrices(asphaltMatrices, pk, parkSurfaceY, 4.0, dummy);
        }
      }

      if (pk.skipMarkings) {
        continue;
      }

      // 駐車白線＆車止めブロックを枠数に応じて自動整列
      const stalls = Math.max(1, pk.stallCount);
      const lineW = 0.11;
      const inset = 0.25;

      if (pk.stallAxis === 'z') {
        // 車両が南北向き（幅=XをstallCount分割、奥行=Z）
        const usableW = Math.max(2.3, pk.width - 0.3);
        const stallW = usableW / stalls;
        const lineLen = Math.min(5.2, Math.max(3.8, pk.depth - inset * 2));
        const zCenter = pk.cz + pk.stopperSide * ((pk.depth - lineLen) * 0.5 - inset);
        const xStart = pk.cx - usableW * 0.5;

        // 縦区画線 (stalls + 1 本)
        for (let s = 0; s <= stalls; s += 1) {
          const lx = xStart + s * stallW;
          dummy.position.set(lx, parkLineY, zCenter);
          dummy.rotation.set(0, 0, 0);
          dummy.scale.set(lineW, 1, lineLen);
          dummy.updateMatrix();
          lineMatrices.push(dummy.matrix.clone());
        }
        // 奥側横線 (1本)
        const backZ = zCenter + pk.stopperSide * (lineLen * 0.5);
        dummy.position.set(pk.cx, parkLineY, backZ);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(usableW + lineW, 1, lineW);
        dummy.updateMatrix();
        lineMatrices.push(dummy.matrix.clone());

        // 車止めブロック（奥側白線から 0.92m 手前、非衝突）
        const stopZ = backZ - pk.stopperSide * 0.92;
        for (let s = 0; s < stalls; s += 1) {
          const scx = xStart + (s + 0.5) * stallW;
          dummy.position.set(scx, stopBaseY, stopZ);
          dummy.rotation.set(0, 0, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          wheelStopMatrices.push(dummy.matrix.clone());
        }
      } else {
        // 車両が東西向き（幅=ZをstallCount分割、奥行=X）
        const usableD = Math.max(2.3, pk.depth - 0.3);
        const stallD = usableD / stalls;
        const lineLen = Math.min(5.2, Math.max(3.8, pk.width - inset * 2));
        const xCenter = pk.cx + pk.stopperSide * ((pk.width - lineLen) * 0.5 - inset);
        const zStart = pk.cz - usableD * 0.5;

        for (let s = 0; s <= stalls; s += 1) {
          const lz = zStart + s * stallD;
          dummy.position.set(xCenter, parkLineY, lz);
          dummy.rotation.set(0, 0, 0);
          dummy.scale.set(lineLen, 1, lineW);
          dummy.updateMatrix();
          lineMatrices.push(dummy.matrix.clone());
        }
        const backX = xCenter + pk.stopperSide * (lineLen * 0.5);
        dummy.position.set(backX, parkLineY, pk.cz);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(lineW, 1, usableD + lineW);
        dummy.updateMatrix();
        lineMatrices.push(dummy.matrix.clone());

        const stopX = backX - pk.stopperSide * 0.92;
        for (let s = 0; s < stalls; s += 1) {
          const scz = zStart + (s + 0.5) * stallD;
          dummy.position.set(stopX, stopBaseY, scz);
          dummy.rotation.set(0, Math.PI * 0.5, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          wheelStopMatrices.push(dummy.matrix.clone());
        }
      }
    }
  }

  // =========================================================================
  // 3. 境界外構（CBブロック塀＋上段縦格子フェンス・生垣・門柱・歩道ガードパイプ・駐車場ポール）
  // =========================================================================
  const boundarySegs = buildLotBoundarySegments(CITY_LOT_RECORDS);
  const blockWallMatrices: THREE.Matrix4[] = [];
  const metalFenceMatrices: THREE.Matrix4[] = [];
  const hedgeMatrices: THREE.Matrix4[] = [];

  for (const seg of boundarySegs) {
    const dx = seg.x1 - seg.x0;
    const dz = seg.z1 - seg.z0;
    const len = Math.hypot(dx, dz);
    if (len < 0.8) continue;

    // モジュール基準軸は +X (長さ方向)
    const yaw = Math.atan2(-dz, dx);
    const cx = (seg.x0 + seg.x1) * 0.5;
    const cz = (seg.z0 + seg.z1) * 0.5;

    if (seg.kind === 'hedge') {
      const count = Math.max(1, Math.round(len / 2.0));
      const step = len / count;
      for (let k = 0; k < count; k += 1) {
        const t = (k + 0.5) / count;
        dummy.position.set(seg.x0 + dx * t, seg.baseY, seg.z0 + dz * t);
        dummy.rotation.set(0, yaw, 0);
        dummy.scale.set(step, 1, 1);
        dummy.updateMatrix();
        hedgeMatrices.push(dummy.matrix.clone());
      }
      // 生垣の薄い静的 OBB（高さ 0.90m < カメラ遮蔽閾値 1.2m）
      addCollider(seg.id, cx, cz, len, 0.44, yaw, seg.baseY, seg.baseY + 0.90);
    } else {
      const count = Math.max(1, Math.round(len / 2.0));
      const step = len / count;
      for (let k = 0; k < count; k += 1) {
        const t = (k + 0.5) / count;
        dummy.position.set(seg.x0 + dx * t, seg.baseY, seg.z0 + dz * t);
        dummy.rotation.set(0, yaw, 0);
        dummy.scale.set(step, 1, 1);
        dummy.updateMatrix();
        blockWallMatrices.push(dummy.matrix.clone());

        if (seg.kind === 'block_fence') {
          metalFenceMatrices.push(dummy.matrix.clone());
        }
      }
      // ブロック塀＋フェンスの薄い静的 OBB（厚さ 0.22m、低塀 0.78m / フェンス付 1.34m）
      const colH = seg.kind === 'block_fence' ? 1.34 : 0.78;
      addCollider(seg.id, cx, cz, len, 0.22, yaw, seg.baseY, seg.baseY + colH);
    }
  }

  // 住宅玄関脇の門柱 (門柱 + 夜間微発光表札灯)
  const gatePillarMatrices: THREE.Matrix4[] = [];
  const gateLampMatrices: THREE.Matrix4[] = [];
  for (const lot of CITY_LOT_RECORDS) {
    if (!lot.gatePillar) continue;
    const gp = lot.gatePillar;
    dummy.position.set(gp.x, lot.baseY, gp.z);
    dummy.rotation.set(0, gp.yaw, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    gatePillarMatrices.push(dummy.matrix.clone());
    gateLampMatrices.push(dummy.matrix.clone());

    addCollider(
      `${lot.lotId}_gate_pillar`,
      gp.x,
      gp.z,
      0.46,
      0.24,
      gp.yaw,
      lot.baseY,
      lot.baseY + 1.44,
    );
  }

  // 日本式歩道ガードパイプ（商業・駅前端）
  const guardPipeMatrices: THREE.Matrix4[] = [];
  const guardPipeBindings: Array<{
    id: string;
    x0: number;
    z0: number;
    x1: number;
    z1: number;
    baseY: number;
    startIdx: number;
    count: number;
  }> = [];
  for (const run of PEDESTRIAN_GUARD_PIPES) {
    const dx = run.x1 - run.x0;
    const dz = run.z1 - run.z0;
    const len = Math.hypot(dx, dz);
    if (len < 1.0) continue;
    const yaw = Math.atan2(-dz, dx);
    const cx = (run.x0 + run.x1) * 0.5;
    const cz = (run.z0 + run.z1) * 0.5;

    const startIdx = guardPipeMatrices.length;
    const count = Math.max(1, Math.round(len / 2.0));
    const step = len / count;
    for (let k = 0; k < count; k += 1) {
      const t = (k + 0.5) / count;
      dummy.position.set(run.x0 + dx * t, run.baseY, run.z0 + dz * t);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(step, 1, 1);
      dummy.updateMatrix();
      guardPipeMatrices.push(dummy.matrix.clone());
    }
    // 歩道ガードパイプの薄い低め OBB (高さ 0.82m)
    addCollider(run.id, cx, cz, len, 0.22, yaw, run.baseY, run.baseY + 0.82);
    guardPipeBindings.push({
      id: run.id,
      x0: run.x0,
      z0: run.z0,
      x1: run.x1,
      z1: run.z1,
      baseY: run.baseY,
      startIdx,
      count,
    });
  }

  // 商業駐車場ポール
  const parkingPoleMatrices: THREE.Matrix4[] = [];
  for (const p of COMMERCIAL_PARKING_POLES) {
    dummy.position.set(p.x, p.baseY, p.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    parkingPoleMatrices.push(dummy.matrix.clone());

    addCollider(p.id, p.x, p.z, 0.22, 0.22, 0, p.baseY, p.baseY + 0.94);
  }

  // =========================================================================
  // 4. InstancedMesh 一括生成（全 castShadow=false・フラスタムカリング有効）
  // =========================================================================
  const unitQuadGeo = trackGeo(new THREE.PlaneGeometry(1, 1));
  unitQuadGeo.rotateX(-Math.PI / 2);

  let activeDrawCalls = 0;

  const emitInstanced = (
    name: string,
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    matrices: readonly THREE.Matrix4[],
    receiveShadow: boolean,
    colors?: readonly number[],
  ): THREE.InstancedMesh | null => {
    if (matrices.length === 0) return null;
    const inst = new THREE.InstancedMesh(geo, mat, matrices.length);
    inst.name = name;
    for (let i = 0; i < matrices.length; i += 1) {
      inst.setMatrixAt(i, matrices[i]);
    }
    if (colors && colors.length === matrices.length) {
      const colScratch = new THREE.Color();
      for (let i = 0; i < colors.length; i += 1) {
        colScratch.setHex(colors[i]);
        inst.setColorAt(i, colScratch);
      }
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    }
    finalizeInstancedMesh(inst, matrices.length, receiveShadow);
    root.add(inst);
    ownedInsts.push(inst);
    activeDrawCalls += 1;
    return inst;
  };

  // 舗装系 (最大 5 DC)
  emitInstanced('LotPaving_DomaConcrete', unitQuadGeo, domaMat, domaMatrices, true);
  emitInstanced('LotPaving_Gravel', unitQuadGeo, gravelMat, gravelMatrices, true);
  emitInstanced('LotPaving_Lawn', unitQuadGeo, lawnMat, lawnMatrices, true);
  emitInstanced('LotPaving_TileAndApproach', unitQuadGeo, tileMat, tileMatrices, true, tileColors);
  emitInstanced('LotPaving_AsphaltParking', unitQuadGeo, asphaltParkingMat, asphaltMatrices, true);

  // 外構構造物系 (最大 6 DC)
  const blockWallGeo = trackGeo(createBlockWallModuleGeometry());
  const metalFenceGeo = trackGeo(createMetalFenceModuleGeometry());
  const hedgeGeo = trackGeo(createHedgeModuleGeometry());
  const gatePillarGeo = trackGeo(createGatePillarGeometry());
  const gateLampGeo = trackGeo(createGatePillarLampGeometry());
  const guardPipeGeo = trackGeo(createGuardPipeModuleGeometry());

  emitInstanced('LotExterior_BlockWalls', blockWallGeo, blockWallMat, blockWallMatrices, true);
  emitInstanced('LotExterior_MetalFences', metalFenceGeo, metalFenceMat, metalFenceMatrices, true);
  emitInstanced('LotExterior_Hedges', hedgeGeo, hedgeMat, hedgeMatrices, true);
  emitInstanced('LotExterior_GatePillars', gatePillarGeo, gatePillarMat, gatePillarMatrices, true);
  const gateLampInst = emitInstanced(
    'LotExterior_GatePillarLamps',
    gateLampGeo,
    gateLampMat,
    gateLampMatrices,
    false,
  );
  const guardPipeInst = emitInstanced(
    'LotExterior_GuardPipes',
    guardPipeGeo,
    guardPipeMat,
    guardPipeMatrices,
    true,
  );

  // 駐車場系 (最大 3 DC — 白線・車止めは非衝突)
  const wheelStopGeo = trackGeo(createWheelStopGeometry());
  const parkingPoleGeo = trackGeo(createParkingPoleGeometry());

  emitInstanced('LotParking_WhiteLines', unitQuadGeo, parkingLineMat, lineMatrices, true);
  emitInstanced('LotParking_WheelStops', wheelStopGeo, wheelStopMat, wheelStopMatrices, true);
  const parkingPoleInst = emitInstanced(
    'LotParking_Poles',
    parkingPoleGeo,
    parkingPoleMat,
    parkingPoleMatrices,
    true,
  );

  if (options.propImpactSystem) {
    const impactSys = options.propImpactSystem;
    if (guardPipeInst) {
      for (let i = 0; i < guardPipeBindings.length; i += 1) {
        const b = guardPipeBindings[i];
        const parts: Array<{ mesh: THREE.InstancedMesh; index: number }> = [];
        for (let k = 0; k < b.count; k += 1) {
          parts.push({ mesh: guardPipeInst, index: b.startIdx + k });
        }
        impactSys.registerProp({
          colliderId: b.id,
          category: 'guardrail',
          tier: 'medium',
          kind: 'rail_fold',
          pivotX: (b.x0 + b.x1) * 0.5,
          pivotY: b.baseY,
          pivotZ: (b.z0 + b.z1) * 0.5,
          heightMeters: 0.82,
          maxTiltRad: 1.38,
          clearanceRadius: 2.3,
          railStart: { x: b.x0, z: b.z0 },
          railEnd: { x: b.x1, z: b.z1 },
          instancedParts: parts,
        });
      }
    }
    if (parkingPoleInst) {
      for (let i = 0; i < COMMERCIAL_PARKING_POLES.length; i += 1) {
        const p = COMMERCIAL_PARKING_POLES[i];
        impactSys.registerProp({
          colliderId: p.id,
          category: 'bollard',
          tier: 'light',
          kind: 'pole_fall',
          pivotX: p.x,
          pivotY: p.baseY,
          pivotZ: p.z,
          heightMeters: 0.94,
          instancedParts: [{ mesh: parkingPoleInst, index: i }],
        });
      }
    }
  }

  // 夜間門柱表札灯の連動
  const GATE_LAMP_WARM = new THREE.Color(0xffe1a8);
  const UNLIT = new THREE.Color(0x000000);
  let lastNight = -1;

  const setNightFactor = (factor: number): void => {
    const clamped = Math.max(0, Math.min(1, factor));
    if (Math.abs(clamped - lastNight) < 0.004) return;
    lastNight = clamped;
    if (clamped > 0.03) {
      gateLampMat.emissive.copy(GATE_LAMP_WARM);
      gateLampMat.emissiveIntensity = clamped * 1.35;
      if (gateLampInst) gateLampInst.visible = true;
    } else {
      gateLampMat.emissive.copy(UNLIT);
      gateLampMat.emissiveIntensity = 0;
      if (gateLampInst) gateLampInst.visible = false;
    }
  };
  setNightFactor(0);

  const lotByBuilding = new Map<string, CityLotRecord>();
  for (const lot of CITY_LOT_RECORDS) {
    if (lot.buildingInstanceId) {
      lotByBuilding.set(lot.buildingInstanceId, lot);
    }
  }

  const stats: CityLotExteriorsStats = {
    lotCount: CITY_LOT_RECORDS.length,
    pavingTileCount:
      domaMatrices.length +
      gravelMatrices.length +
      lawnMatrices.length +
      tileMatrices.length +
      asphaltMatrices.length,
    blockWallSegmentCount: blockWallMatrices.length,
    metalFenceSegmentCount: metalFenceMatrices.length,
    hedgeSegmentCount: hedgeMatrices.length,
    gatePillarCount: gatePillarMatrices.length,
    guardPipeSegmentCount: guardPipeMatrices.length,
    parkingLineCount: lineMatrices.length,
    wheelStopCount: wheelStopMatrices.length,
    parkingPoleCount: parkingPoleMatrices.length,
    colliderCount: colliderIds.length,
    drawCalls: activeDrawCalls,
    // 256x256 RGBA8 × 6枚 (+Mip) = 6 × 0.333 MB ≈ 2.00 MB
    estimatedVramWithMipmapsMB: 2.0,
  };

  return {
    group: root,
    getLotRecords: () => CITY_LOT_RECORDS,
    getLotByBuildingId: (instanceId: string) => lotByBuilding.get(instanceId),
    getWettableMaterials: () => wettableMats,
    getVegetationMaterials: () => vegetationMats,
    setNightFactor,
    getStats: () => stats,
    dispose: () => {
      for (const id of colliderIds) {
        collisionWorld.removeCollider(id);
      }
      colliderIds.length = 0;
      scene.remove(root);
      for (const inst of ownedInsts) inst.dispose();
      ownedInsts.length = 0;
      for (const g of ownedGeos) g.dispose();
      ownedGeos.length = 0;
      for (const m of ownedMats) m.dispose();
      ownedMats.length = 0;
      for (const t of ownedTexs) {
        if (!isSharedPbrTexture(t)) t.dispose();
      }
      ownedTexs.length = 0;
      wettableMats.length = 0;
      vegetationMats.length = 0;
    },
  };
}

// ===========================================================================
// 手続き型共有ジオメトリ群（箱モデルを避けた面取り・笠木・格子・円柱造形）
// ===========================================================================

/** 日本の標準コンクリートブロック塀モジュール（長さ 1.0m 基準、基礎帯＋CB本体＋笠木） */
function createBlockWallModuleGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  // 1. 基礎コンクリート帯 (Y=0.00..0.06)
  const plinth = new THREE.BoxGeometry(1.0, 0.06, 0.21);
  plinth.translate(0, 0.03, 0);
  parts.push(plinth);

  // 2. CB ブロック本体 (Y=0.06..0.67)
  const body = new THREE.BoxGeometry(1.0, 0.61, 0.15);
  body.translate(0, 0.365, 0);
  parts.push(body);

  // 3. 上端笠木 (Y=0.67..0.725、わずかに張り出し)
  const cap = new THREE.BoxGeometry(1.004, 0.055, 0.195);
  cap.translate(0, 0.6975, 0);
  parts.push(cap);

  return mergeSimpleGeometries(parts, true);
}

/** ブロック塀上段のアルミ縦格子フェンスモジュール（長さ 1.0m 基準、Y=0.725..1.34） */
function createMetalFenceModuleGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  // 上下横桟
  const bottomRail = new THREE.BoxGeometry(0.98, 0.028, 0.032);
  bottomRail.translate(0, 0.785, 0);
  parts.push(bottomRail);

  const topRail = new THREE.BoxGeometry(0.99, 0.032, 0.036);
  topRail.translate(0, 1.324, 0);
  parts.push(topRail);

  // 左右支柱（笠木へ差し込み）
  for (const sx of [-0.485, 0.485]) {
    const post = new THREE.BoxGeometry(0.036, 0.63, 0.038);
    post.translate(sx, 1.03, 0);
    parts.push(post);
  }

  // 縦格子（6本均等配置）
  for (let i = 0; i < 6; i += 1) {
    const lx = -0.375 + i * 0.15;
    const picket = new THREE.BoxGeometry(0.016, 0.54, 0.018);
    picket.translate(lx, 1.055, 0);
    parts.push(picket);
  }

  return mergeSimpleGeometries(parts, true);
}

/** 刈り込み日本生垣（生垣：長さ 1.0m 基準、下部が広がり上部が面取りされた有機的プロファイル） */
function createHedgeModuleGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  // 下段ボリューム (Y=0.00..0.56)
  const lower = new THREE.BoxGeometry(1.0, 0.56, 0.46);
  lower.translate(0, 0.28, 0);
  parts.push(lower);

  // 中段やや窄まり (Y=0.52..0.78)
  const mid = new THREE.BoxGeometry(0.995, 0.26, 0.40);
  mid.translate(0, 0.65, 0);
  parts.push(mid);

  // 上段刈り込みクラウン (Y=0.75..0.88)
  const crown = new THREE.BoxGeometry(0.99, 0.13, 0.30);
  crown.translate(0, 0.815, 0);
  parts.push(crown);

  return mergeSimpleGeometries(parts, true);
}

/** 日本住宅の玄関脇機能門柱（基礎＋本体＋笠木＋ポスト投函口＋インターホン台座） */
function createGatePillarGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  // 基礎台座
  const base = new THREE.BoxGeometry(0.46, 0.08, 0.22);
  base.translate(0, 0.04, 0);
  parts.push(base);

  // 門柱本体
  const body = new THREE.BoxGeometry(0.40, 1.30, 0.16);
  body.translate(0, 0.73, 0);
  parts.push(body);

  // 上部笠木
  const cap = new THREE.BoxGeometry(0.45, 0.055, 0.21);
  cap.translate(0, 1.405, 0);
  parts.push(cap);

  // 郵便ポスト前面口金（+Z正面）
  const mailSlot = new THREE.BoxGeometry(0.32, 0.10, 0.035);
  mailSlot.translate(0, 0.94, 0.09);
  parts.push(mailSlot);

  // インターホン＆表札プレート
  const intercom = new THREE.BoxGeometry(0.11, 0.15, 0.03);
  intercom.translate(0.08, 1.15, 0.09);
  parts.push(intercom);

  const nameplate = new THREE.BoxGeometry(0.16, 0.08, 0.02);
  nameplate.translate(-0.07, 1.18, 0.085);
  parts.push(nameplate);

  // 表札灯バイザー
  const visor = new THREE.BoxGeometry(0.28, 0.025, 0.08);
  visor.translate(0, 1.335, 0.105);
  parts.push(visor);

  return mergeSimpleGeometries(parts, true);
}

/** 門柱上部の表札灯レンズ（夜間微発光用） */
function createGatePillarLampGeometry(): THREE.BufferGeometry {
  const lamp = new THREE.BoxGeometry(0.22, 0.032, 0.045);
  lamp.translate(0, 1.31, 0.098);
  return lamp;
}

/** 日本式白〜シルバー系歩道ガードパイプ（長さ 1.0m 基準、両端支柱＋ベースプレート＋上下2段パイプ） */
function createGuardPipeModuleGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  for (const sx of [-0.47, 0.47]) {
    // 支柱（円柱）
    const post = new THREE.CylinderGeometry(0.032, 0.034, 0.80, 10);
    post.translate(sx, 0.40, 0);
    parts.push(post);

    // ベースフランジ
    const flange = new THREE.CylinderGeometry(0.068, 0.072, 0.024, 10);
    flange.translate(sx, 0.012, 0);
    parts.push(flange);

    // 上端ドームキャップ
    const cap = new THREE.SphereGeometry(0.034, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.5);
    cap.translate(sx, 0.80, 0);
    parts.push(cap);
  }

  // 上下2段の水平ガードパイプ（+X方向）
  for (const ry of [0.74, 0.42]) {
    const rail = new THREE.CylinderGeometry(0.024, 0.024, 0.96, 10);
    rail.rotateZ(Math.PI * 0.5);
    rail.translate(0, ry, 0);
    parts.push(rail);
  }

  return mergeSimpleGeometries(parts, true);
}

/** 日本式コンクリート製車止めブロック（面取り台形断面 1.62m × 0.16m × 0.11m、非衝突） */
function createWheelStopGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  // Z断面（底幅 0.16m、天幅 0.10m、高さ 0.11m の台形）
  shape.moveTo(-0.08, 0);
  shape.lineTo(0.08, 0);
  shape.lineTo(0.052, 0.105);
  shape.lineTo(0.042, 0.112);
  shape.lineTo(-0.042, 0.112);
  shape.lineTo(-0.052, 0.105);
  shape.closePath();

  const extrude = new THREE.ExtrudeGeometry(shape, {
    depth: 1.60,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.010,
    bevelSegments: 1,
    steps: 1,
  });
  // Extrude 方向 (+Z) を +X 方向（車幅方向）へ回転し中心揃え
  extrude.translate(0, 0, -0.80);
  extrude.rotateY(Math.PI * 0.5);
  extrude.computeVertexNormals();
  return extrude;
}

/** 商業駐車場向け車止めポール（円柱＋ベースフランジ＋上部反射リング＋丸頭キャップ） */
function createParkingPoleGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  const flange = new THREE.CylinderGeometry(0.095, 0.102, 0.028, 12);
  flange.translate(0, 0.014, 0);
  parts.push(flange);

  const body = new THREE.CylinderGeometry(0.044, 0.046, 0.88, 12);
  body.translate(0, 0.455, 0);
  parts.push(body);

  const ring = new THREE.CylinderGeometry(0.049, 0.049, 0.075, 12);
  ring.translate(0, 0.77, 0);
  parts.push(ring);

  const cap = new THREE.SphereGeometry(0.045, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.5);
  cap.translate(0, 0.895, 0);
  parts.push(cap);

  return mergeSimpleGeometries(parts, true);
}

// ===========================================================================
// 256×256 軽量手続き型 CanvasTexture 生成群（各 0.33MB w/ Mips）
// ===========================================================================

function finalizeCanvasTexture(
  canvas: HTMLCanvasElement,
  aniso: number,
  repeatX = 1,
  repeatY = 1,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = aniso;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** 刷毛引き土間コンクリート（伸縮目地・細粒骨材） */
function createDomaConcreteTexture(aniso: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const img = ctx.createImageData(size, size);
    const d = img.data;
    for (let y = 0; y < size; y += 1) {
      const v = y / size;
      for (let x = 0; x < size; x += 1) {
        const u = x / size;
        const nMacro = samplePeriodicNoise(u, v, 4, 4, 1103);
        const nFine = samplePeriodicNoise(u, v, 36, 36, 1151);
        const nBroom = samplePeriodicNoise(u, v, 8, 96, 1187);

        // 周囲と中央の伸縮目地
        const edgeDist = Math.min(x, size - 1 - x, y, size - 1 - y);
        const joint = edgeDist < 3 ? 0.68 + (edgeDist / 3) * 0.24 : 1.0;

        const base = (176 + nMacro * 18 + (nFine - 0.5) * 14 + (nBroom - 0.5) * 8) * joint;
        const o = (y * size + x) * 4;
        d[o] = Math.min(255, Math.max(0, Math.round(base * 1.01)));
        d[o + 1] = Math.min(255, Math.max(0, Math.round(base * 1.00)));
        d[o + 2] = Math.min(255, Math.max(0, Math.round(base * 0.97)));
        d[o + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }
  return finalizeCanvasTexture(canvas, aniso, 1, 1);
}

/** 日本住宅の敷き砂利・砕石ベース */
function createGravelYardTexture(aniso: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const img = ctx.createImageData(size, size);
    const d = img.data;
    for (let y = 0; y < size; y += 1) {
      const v = y / size;
      for (let x = 0; x < size; x += 1) {
        const u = x / size;
        const nMacro = samplePeriodicNoise(u, v, 5, 5, 1301);
        const nPeb1 = samplePeriodicNoise(u, v, 42, 42, 1327);
        const nPeb2 = samplePeriodicNoise(u, v, 88, 88, 1361);
        const tint = samplePeriodicNoise(u, v, 24, 24, 1399);

        const lum = 128 + nMacro * 18 + (nPeb1 - 0.5) * 34 + (nPeb2 - 0.5) * 28;
        const warm = (tint - 0.5) * 14;
        const o = (y * size + x) * 4;
        d[o] = Math.min(255, Math.max(0, Math.round(lum + warm)));
        d[o + 1] = Math.min(255, Math.max(0, Math.round(lum + warm * 0.45)));
        d[o + 2] = Math.min(255, Math.max(0, Math.round(lum - warm * 0.35)));
        d[o + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }
  return finalizeCanvasTexture(canvas, aniso, 2, 2);
}

/** 住宅庭の自然芝生（公園芝生と調和する落ち着いた日本芝トーン） */
function createYardLawnTexture(aniso: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const img = ctx.createImageData(size, size);
    const d = img.data;
    for (let y = 0; y < size; y += 1) {
      const v = y / size;
      for (let x = 0; x < size; x += 1) {
        const u = x / size;
        const nMacro = samplePeriodicNoise(u, v, 4, 4, 1511);
        const nBlade = samplePeriodicNoise(u, v, 56, 56, 1543);
        const nDry = samplePeriodicNoise(u, v, 14, 14, 1579);

        const r = 74 + nMacro * 18 + nDry * 22 + (nBlade - 0.5) * 16;
        const g = 112 + nMacro * 22 + nDry * 8 + (nBlade - 0.5) * 24;
        const b = 54 + nMacro * 10 + (nBlade - 0.5) * 12;
        const o = (y * size + x) * 4;
        d[o] = Math.min(255, Math.max(0, Math.round(r)));
        d[o + 1] = Math.min(255, Math.max(0, Math.round(g)));
        d[o + 2] = Math.min(255, Math.max(0, Math.round(b)));
        d[o + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }
  return finalizeCanvasTexture(canvas, aniso, 2, 2);
}

/** 商業・玄関アプローチ用インターロッキング敷石タイル */
function createCommercialTileTexture(aniso: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const img = ctx.createImageData(size, size);
    const d = img.data;
    const cols = 4;
    const rows = 8;
    const cellW = size / cols;
    const cellH = size / rows;

    for (let y = 0; y < size; y += 1) {
      const v = y / size;
      const row = Math.floor(y / cellH);
      const localY = y - row * cellH;
      const stagger = (row % 2) * (cellW * 0.5);

      for (let x = 0; x < size; x += 1) {
        const u = x / size;
        const sx = (x + stagger) % size;
        const col = Math.floor(sx / cellW);
        const localX = sx - col * cellW;

        const nFine = samplePeriodicNoise(u, v, 48, 48, 1709);
        const tileHash = samplePeriodicNoise((col + 0.5) / cols, (row + 0.5) / rows, cols, rows, 1741);

        const isGrout = localX < 2.2 || localX > cellW - 2.2 || localY < 2.0 || localY > cellH - 2.0;
        const base = isGrout
          ? 122 + (nFine - 0.5) * 14
          : 186 + (tileHash - 0.5) * 20 + (nFine - 0.5) * 12;

        const o = (y * size + x) * 4;
        d[o] = Math.min(255, Math.max(0, Math.round(base * 1.02)));
        d[o + 1] = Math.min(255, Math.max(0, Math.round(base * 1.00)));
        d[o + 2] = Math.min(255, Math.max(0, Math.round(base * 0.96)));
        d[o + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }
  return finalizeCanvasTexture(canvas, aniso, 2, 2);
}

/** 日本標準 CB コンクリートブロック塀テクスチャ（390×190mm 目地・下部雨染み） */
function createBlockWallTexture(aniso: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const img = ctx.createImageData(size, size);
    const d = img.data;
    const cols = 4;
    const rows = 4;
    const cellW = size / cols;
    const cellH = size / rows;

    for (let y = 0; y < size; y += 1) {
      const vTopDown = y / (size - 1);
      const row = Math.floor(y / cellH);
      const localY = y - row * cellH;
      const stagger = (row % 2) * (cellW * 0.5);

      for (let x = 0; x < size; x += 1) {
        const u = x / size;
        const sx = (x + stagger) % size;
        const col = Math.floor(sx / cellW);
        const localX = sx - col * cellW;

        const nMacro = samplePeriodicNoise(u, vTopDown, 6, 6, 1907);
        const nGrain = samplePeriodicNoise(u, vTopDown, 64, 64, 1933);
        const blockTone = samplePeriodicNoise((col + 0.5) / cols, (row + 0.5) / rows, cols, rows, 1973);

        const isJoint = localX < 2.4 || localX > cellW - 2.4 || localY < 2.6 || localY > cellH - 2.6;
        // 下部の自然な雨跳ね・ウェザリング
        const grime = vTopDown > 0.62 ? ((vTopDown - 0.62) / 0.38) * 26 : 0;

        const lum = isJoint
          ? 112 + (nGrain - 0.5) * 12 - grime * 0.5
          : 170 + (blockTone - 0.5) * 14 + (nMacro - 0.5) * 14 + (nGrain - 0.5) * 16 - grime;

        const o = (y * size + x) * 4;
        d[o] = Math.min(255, Math.max(0, Math.round(lum * 1.00)));
        d[o + 1] = Math.min(255, Math.max(0, Math.round(lum * 1.00)));
        d[o + 2] = Math.min(255, Math.max(0, Math.round(lum * 0.98)));
        d[o + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }
  return finalizeCanvasTexture(canvas, aniso, 1, 1);
}

/** 刈り込み生垣の多層リーフテクスチャ（深緑の陰影と若葉ハイライト） */
function createHedgeFoliageTexture(aniso: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const img = ctx.createImageData(size, size);
    const d = img.data;
    for (let y = 0; y < size; y += 1) {
      const vTopDown = y / (size - 1);
      for (let x = 0; x < size; x += 1) {
        const u = x / size;
        const nCluster = samplePeriodicNoise(u, vTopDown, 12, 12, 2111);
        const nLeaf = samplePeriodicNoise(u, vTopDown, 44, 44, 2143);
        const nMicro = samplePeriodicNoise(u, vTopDown, 96, 96, 2179);

        // 上部が日向でやや明るく、下部が木陰で深い緑
        const shadeY = 1.08 - vTopDown * 0.24;
        const leafMix = nCluster * 0.45 + nLeaf * 0.35 + nMicro * 0.20;
        const r = (40 + leafMix * 44) * shadeY;
        const g = (74 + leafMix * 68) * shadeY;
        const b = (36 + leafMix * 28) * shadeY;

        const o = (y * size + x) * 4;
        d[o] = Math.min(255, Math.max(0, Math.round(r)));
        d[o + 1] = Math.min(255, Math.max(0, Math.round(g)));
        d[o + 2] = Math.min(255, Math.max(0, Math.round(b)));
        d[o + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }
  return finalizeCanvasTexture(canvas, aniso, 1, 1);
}
