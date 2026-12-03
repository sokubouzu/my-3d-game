import type { VehicleMaterialSanitizeProfile } from '../vehicle/vehicleAssetCache';
import type { WheelNodeBinding, WheelSlot } from '../vehicle/vehicleConfig';
import type { VehicleLightLayout } from '../vehicle/vehicleLights';

export interface TrafficVehicleConfig {
  /** コライダー・識別用固有 ID */
  id: string;
  /** docs/ASSET_MANIFEST.json の assetId */
  assetId: string;
  /** 表示用名称 */
  displayName: string;
  /** public/ からの相対 URL */
  url: string;
  /** 目標全長 (m) */
  targetLengthMeters: number;
  /** 元モデルの前方を +Z へ揃えるための Y 軸補正角 (rad) */
  modelForwardCorrectionY: number;
  /** 巡航速度 (m/s) — 約 30〜40 km/h (8.3〜11.1 m/s) */
  cruiseSpeedMs: number;
  /** 初期配置セグメント ID */
  startSegmentId: string;
  /** 初期セグメント上の開始距離 (m) */
  startDistance: number;
  /** 交差点での進行方向選択パターン (0=直進, 1=左折, 2=右折) */
  turnPattern: readonly number[];
  /** コリジョンボックス縮小率 */
  colliderShrink: number;
  /** ロード完了前の暫定寸法 (m) */
  placeholderDimensions: { width: number; height: number; length: number };
  /** リアルタイムシャドウ投影の有無 (M1 iPad Air 最適化: AI車両は false で軽量化) */
  castShadow: boolean;
  /** 4輪の独立ノード定義 */
  wheels: Record<WheelSlot, WheelNodeBinding>;
  /** PHASE 5-VEH1: BBox 計測前に除外する不要ノード名（GLB内蔵影プレーン等） */
  excludeNodeNames?: readonly string[];
  /** PHASE 5-VEH1: 全長正規化後の幅・高さ微調整倍率（独立車輪は真円補正） */
  scaleMultiplier?: { x: number; y: number; z: number };
  /** PHASE 5-VEH1: ミラー張り出し除外用の実車体幅 (m) */
  colliderWidthOverride?: number;
  /** PHASE 5-VEH1: 車体実効高さ (m) */
  bodyHeightOverrideMeters?: number;
  /** PHASE 5-VEH1: マテリアル正規化プロファイル */
  materialSanitizeProfile?: VehicleMaterialSanitizeProfile;
  /** PHASE 5-VEH1: ヘッドライト・テールランプ配置レイアウト */
  lightLayout?: VehicleLightLayout;
}

const INNOVA_WHEELS: Record<WheelSlot, WheelNodeBinding> = {
  frontLeft: {
    spinNodeNames: ['paint.044', 'paint.041', 'paint.045', 'Cylinder.039'],
    steerOnlyNodeNames: ['Cylinder.045'],
    steerable: true,
  },
  frontRight: {
    spinNodeNames: ['paint.042', 'paint.040', 'paint.043', 'Cylinder.040'],
    steerOnlyNodeNames: ['Cylinder.041'],
    steerable: true,
  },
  rearLeft: {
    spinNodeNames: ['paint.038', 'paint.035', 'paint.039'],
    steerOnlyNodeNames: [],
    steerable: false,
  },
  rearRight: {
    spinNodeNames: ['paint.036', 'paint.027', 'paint.037', 'Cylinder.044'],
    steerOnlyNodeNames: [],
    steerable: false,
  },
};

const THUNDERBOLT_WHEELS: Record<WheelSlot, WheelNodeBinding> = {
  frontLeft: {
    spinNodeNames: ['Thunderbolt96_WheelStock_FL'],
    steerOnlyNodeNames: ['Thunderbolt96_CaliperStock_FL'],
    steerable: true,
  },
  frontRight: {
    spinNodeNames: ['Thunderbolt96_WheelStock_FR'],
    steerOnlyNodeNames: ['Thunderbolt96_CaliperStock_FR'],
    steerable: true,
  },
  rearLeft: {
    spinNodeNames: ['Thunderbolt96_WheelStock_RL'],
    steerOnlyNodeNames: [],
    steerable: false,
  },
  rearRight: {
    spinNodeNames: ['Thunderbolt96_WheelStock_RR'],
    steerOnlyNodeNames: [],
    steerable: false,
  },
};

const CITY_BUS_WHEELS: Record<WheelSlot, WheelNodeBinding> = {
  frontLeft: {
    spinNodeNames: ['Wheel_FL'],
    steerOnlyNodeNames: [],
    steerable: true,
  },
  frontRight: {
    spinNodeNames: ['Wheel_FR'],
    steerOnlyNodeNames: [],
    steerable: true,
  },
  rearLeft: {
    spinNodeNames: ['Wheel_RL'],
    steerOnlyNodeNames: [],
    steerable: false,
  },
  rearRight: {
    spinNodeNames: ['Wheel_RR'],
    steerOnlyNodeNames: [],
    steerable: false,
  },
};

const CITY_BUS_LIGHT_LAYOUT: VehicleLightLayout = {
  frontShape: 'box',
  frontOffset: { x: 0.86, y: 0.84, z: 5.02 },
  frontSize: { width: 0.28, height: 0.14, depth: 0.04 },
  frontHaloOffsetZ: 0.12,
  frontHaloScale: [1.15, 0.86],
  rearOffset: { x: 0.88, y: 0.96, z: -5.02 },
  rearSize: { width: 0.24, height: 0.22, depth: 0.04 },
  rearHaloOffsetZ: -0.1,
  rearHaloScale: [0.95, 0.72],
  hideMeshWhenOff: true,
  nativeFrontMaterialNames: ['RoAZ_5236'],
};

/**
 * 3-A / 5-VEH1: 承認済み実車 GLB を用いた 6 台の一般 AI 交通車両定義。
 * - 既存4台: Toyota Kijang Innova 2.0 G × 2台 + Thunderbolt 96 Interceptor × 2台（変更なし）
 * - PHASE 5-VEH1 追加2台: 超軽量路線バス City Bus（5,561 tris）× 2台
 *   （プレイヤー用路線バスと同一 GLB テンプレート・テクスチャを完全共有し追加 VRAM 0・castShadow 0）
 *   1) 大通り信号交差点 ↔ 北外周公園ルート（左側通行・信号停止・車間維持）
 *   2) 外周環状大通り・駅前南〜西新都心〜公園〜東商店街ループ
 */
export const TRAFFIC_VEHICLE_CONFIGS: readonly TrafficVehicleConfig[] = [
  {
    id: 'traffic_ai_innova_north',
    assetId: '2011_-_13_toyota_kijang_innova_2.0_g_tgn40',
    displayName: 'Traffic Innova #1',
    url: './assets/vehicles/2011_-_13_toyota_kijang_innova_2.0_g_tgn40.glb',
    targetLengthMeters: 4.6,
    modelForwardCorrectionY: Math.PI,
    cruiseSpeedMs: 9.4, // ~34 km/h
    startSegmentId: 'N_IN',
    startDistance: 28.0,
    turnPattern: [0, 1, 0, 2],
    colliderShrink: 0.92,
    placeholderDimensions: { width: 1.89, height: 1.74, length: 4.6 },
    castShadow: false,
    wheels: INNOVA_WHEELS,
  },
  {
    id: 'traffic_ai_sedan_south',
    assetId: 'thunderbolt_96_interceptor_-_low_poly_model',
    displayName: 'Traffic Sedan #1',
    url: './assets/vehicles/thunderbolt_96_interceptor_-_low_poly_model.glb',
    targetLengthMeters: 4.7,
    modelForwardCorrectionY: -Math.PI / 2,
    cruiseSpeedMs: 10.0, // ~36 km/h
    startSegmentId: 'S_IN',
    startDistance: 26.0,
    turnPattern: [1, 0, 2, 0],
    colliderShrink: 0.92,
    placeholderDimensions: { width: 1.95, height: 1.5, length: 4.7 },
    castShadow: false,
    wheels: THUNDERBOLT_WHEELS,
  },
  {
    id: 'traffic_ai_innova_west',
    assetId: '2011_-_13_toyota_kijang_innova_2.0_g_tgn40',
    displayName: 'Traffic Innova #2',
    url: './assets/vehicles/2011_-_13_toyota_kijang_innova_2.0_g_tgn40.glb',
    targetLengthMeters: 4.6,
    modelForwardCorrectionY: Math.PI,
    cruiseSpeedMs: 8.9, // ~32 km/h
    startSegmentId: 'W_IN',
    startDistance: 20.0,
    turnPattern: [2, 0, 1, 0],
    colliderShrink: 0.92,
    placeholderDimensions: { width: 1.89, height: 1.74, length: 4.6 },
    castShadow: false,
    wheels: INNOVA_WHEELS,
  },
  {
    id: 'traffic_ai_sedan_east',
    assetId: 'thunderbolt_96_interceptor_-_low_poly_model',
    displayName: 'Traffic Sedan #2',
    url: './assets/vehicles/thunderbolt_96_interceptor_-_low_poly_model.glb',
    targetLengthMeters: 4.7,
    modelForwardCorrectionY: -Math.PI / 2,
    cruiseSpeedMs: 10.5, // ~38 km/h
    startSegmentId: 'E_IN',
    startDistance: 18.0,
    turnPattern: [0, 2, 1, 0],
    colliderShrink: 0.92,
    placeholderDimensions: { width: 1.95, height: 1.5, length: 4.7 },
    castShadow: false,
    wheels: THUNDERBOLT_WHEELS,
  },
  {
    id: 'traffic_ai_city_bus_main',
    assetId: 'city_bus_-_rigged__-5236',
    displayName: '路線バス AI #1（大通り循環）',
    url: './assets/vehicles/city_bus_-_rigged__-5236.glb',
    targetLengthMeters: 10.2,
    modelForwardCorrectionY: Math.PI,
    scaleMultiplier: { x: 1.04, y: 1.21, z: 1.0 },
    colliderWidthOverride: 2.42,
    bodyHeightOverrideMeters: 3.04,
    excludeNodeNames: ['ShadowPlane', 'ShadowPlane_RoAZ_5236_Shadow_0'],
    materialSanitizeProfile: 'city_bus',
    lightLayout: CITY_BUS_LIGHT_LAYOUT,
    cruiseSpeedMs: 8.1, // ~29 km/h
    startSegmentId: 'BUS_W_IN',
    startDistance: 20.0, // x = -96, z = -1.65 (既存 Innova から十分な車間を確保)
    turnPattern: [0],
    colliderShrink: 0.94,
    placeholderDimensions: { width: 2.42, height: 3.04, length: 10.2 },
    castShadow: false,
    wheels: CITY_BUS_WHEELS,
  },
  {
    id: 'traffic_ai_city_bus_ring',
    assetId: 'city_bus_-_rigged__-5236',
    displayName: '路線バス AI #2（駅前・外周大通り）',
    url: './assets/vehicles/city_bus_-_rigged__-5236.glb',
    targetLengthMeters: 10.2,
    modelForwardCorrectionY: Math.PI,
    scaleMultiplier: { x: 1.04, y: 1.21, z: 1.0 },
    colliderWidthOverride: 2.42,
    bodyHeightOverrideMeters: 3.04,
    excludeNodeNames: ['ShadowPlane', 'ShadowPlane_RoAZ_5236_Shadow_0'],
    materialSanitizeProfile: 'city_bus',
    lightLayout: CITY_BUS_LIGHT_LAYOUT,
    cruiseSpeedMs: 9.0, // ~32 km/h
    startSegmentId: 'BUS_CW_S',
    startDistance: 52.0, // x = +40, z = +137.5 (駅前南大通りを西進)
    turnPattern: [0],
    colliderShrink: 0.94,
    placeholderDimensions: { width: 2.42, height: 3.04, length: 10.2 },
    castShadow: false,
    wheels: CITY_BUS_WHEELS,
  },
];
