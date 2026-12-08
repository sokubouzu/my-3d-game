import type { TrafficAxis } from '../traffic/trafficLights';
import type { PedestrianRole } from './pedestrianCatalog';

export type PedestrianPoiKind =
  | 'shop'
  | 'bench'
  | 'vending'
  | 'plaza'
  | 'scenic'
  | 'meeting'
  | 'cooldown'
  | 'chat';

export type PedestrianDistrictZone =
  | 'central'
  | 'station'
  | 'park'
  | 'east_street'
  | 'west_town';

export interface PedestrianWaypoint {
  x: number;
  z: number;
  /** このウェイポイントから次のウェイポイントへ向かう区間が横断歩道の場合、連動する信号軸 */
  nextCrosswalkAxis?: TrafficAxis;
  /** 店舗前・自販機・公園ベンチ・待ち合わせ広場・景観・ジョグ小休止・立ち話などの目的地点 */
  poiKind?: PedestrianPoiKind;
  /** 立ち止まって店舗・自販機・噴水・広場等を眺める際に向く基準ヨー角 (rad) */
  poiLookYaw?: number;
}

export interface ChatPairBinding {
  readonly pairId: string;
  readonly partnerId: string;
  /** ペアが立ち話をする基準点 X (m) */
  readonly standX: number;
  /** ペアが立ち話をする基準点 Z (m) */
  readonly standZ: number;
  /** パートナー立ち位置 X (m)（向き合わせ用） */
  readonly partnerX: number;
  /** パートナー立ち位置 Z (m) */
  readonly partnerZ: number;
  /** 最初に話し手になる側か */
  readonly initialSpeaker: boolean;
}

export interface StationaryNpcAnchor {
  readonly x: number;
  readonly z: number;
  readonly homeYaw: number;
}

export interface PedestrianConfig {
  id: string;
  /** PHASE 5-NPC1: 住民の職業・目的ロール（6タイプ） */
  role: PedestrianRole;
  /** 主な活動エリア（時間帯連動の活動度調整に使用） */
  zone: PedestrianDistrictZone;
  /** 夜間（night）に活動継続しやすいか（駅前・大通り・提灯商店街は true、暗い公園奥・住宅奥は低め） */
  nightActive: boolean;
  /** 巡航歩行速度 (m/s) */
  walkSpeedMs: number;
  /** ジョガー用ランニング速度 (m/s) */
  jogSpeedMs?: number;
  /** 基準身長 (m) */
  heightMeters: number;
  /** 互換用ティント */
  tintHex: number;
  /** 初期ウェイポイントインデックス */
  startWaypointIndex: number;
  /** アニメーション初期位相オフセット (秒) */
  animPhaseOffsetSec: number;
  /** PHASE 5-NPC2: 2人組立ち話ペア設定（駅前・公園・商店街の計3組6名） */
  chatPair?: ChatPairBinding;
  /** PHASE 5-NPC3b: 常駐する重要NPCフラグ */
  isImportant?: boolean;
  /** PHASE 5-NPC3b: 固定歩道位置に常駐するアンカー座標＆基準向き */
  stationaryAnchor?: StationaryNpcAnchor;
  /** 目的駆動の巡回ウェイポイント列 */
  waypoints: readonly PedestrianWaypoint[];
}

/**
 * PHASE 5-NPC1 / 5-NPC2: 街全体で目的を持って生活する 28 名の住民 NPC 定義（6ロール × 5エリア）。
 * - 軽量シミュレーション層で常時 28 名を駆動し、プレイヤー周辺 56m 以内の最大 12 名をリアル 3D SkinnedMesh プールで描画。
 * - すべてのウェイポイントは歩道中央レーン（自販機・電柱・街灯から十分離れた安全位置）へ配置し、
 *   さらにロード時に `PedestrianSpatialGrid.snapPoiToSafeStandPoint` で自動安全スナップする。
 * - 駅前広場・さくら中央公園・中央商業通りの3箇所に「2人組の立ち話（`chat_pair`）」を自然配置。
 */
export const PEDESTRIAN_CONFIGS: readonly PedestrianConfig[] = [
  // =========================================================================
  // 1..6: COMMUTER（通勤・ビジネス 6名：駅前 ↔ 中央大通り ↔ 西新都心オフィス通り）
  // =========================================================================
  {
    id: 'cit_commuter_01',
    role: 'commuter',
    zone: 'central',
    nightActive: true,
    walkSpeedMs: 1.42,
    heightMeters: 1.76,
    tintHex: 0xffffff,
    startWaypointIndex: 0,
    animPhaseOffsetSec: 0.0,
    waypoints: [
      { x: -8.6, z: 72.0, poiKind: 'meeting', poiLookYaw: 0 },
      { x: -8.8, z: 44.0, poiKind: 'vending', poiLookYaw: -Math.PI / 2 },
      { x: -8.8, z: 24.0, poiKind: 'vending', poiLookYaw: -Math.PI / 2 },
      { x: -8.6, z: 10.5 },
      { x: -8.4, z: 7.1, nextCrosswalkAxis: 'NS' },
      { x: -8.4, z: -7.1 },
      { x: -8.6, z: -10.5 },
      { x: -8.8, z: -38.0, poiKind: 'vending', poiLookYaw: -Math.PI / 2 },
      { x: -7.4, z: -38.0 },
      { x: -7.4, z: -10.5 },
      { x: -8.4, z: -7.1, nextCrosswalkAxis: 'NS' },
      { x: -8.4, z: 7.1 },
      { x: -7.4, z: 10.5 },
      { x: -7.4, z: 72.0 },
    ],
  },
  {
    id: 'cit_commuter_02',
    role: 'commuter',
    zone: 'station',
    nightActive: true,
    walkSpeedMs: 1.38,
    heightMeters: 1.62,
    tintHex: 0xffffff,
    startWaypointIndex: 0,
    animPhaseOffsetSec: 0.35,
    chatPair: {
      pairId: 'pair_station',
      partnerId: 'cit_caller_02',
      standX: -23.2,
      standZ: 103.18,
      partnerX: -23.2,
      partnerZ: 104.42,
      initialSpeaker: true,
    },
    waypoints: [
      { x: -23.2, z: 103.18, poiKind: 'chat', poiLookYaw: 0 },
      { x: -24.0, z: 112.5, poiKind: 'bench', poiLookYaw: Math.PI / 2 },
      { x: -24.0, z: 91.5, poiKind: 'vending', poiLookYaw: -Math.PI / 2 },
      { x: -22.2, z: 83.5 },
      { x: -8.6, z: 81.5 },
      { x: -8.6, z: 52.0 },
      { x: -7.4, z: 52.0 },
      { x: -7.4, z: 81.5 },
      { x: -22.2, z: 86.0 },
    ],
  },
  {
    id: 'cit_commuter_03',
    role: 'commuter',
    zone: 'central',
    nightActive: true,
    walkSpeedMs: 1.46,
    heightMeters: 1.80,
    tintHex: 0xffffff,
    startWaypointIndex: 3,
    animPhaseOffsetSec: 0.72,
    waypoints: [
      { x: 8.6, z: 72.0 },
      { x: 8.8, z: 52.0, poiKind: 'vending', poiLookYaw: Math.PI / 2 },
      { x: 8.8, z: 14.0, poiKind: 'vending', poiLookYaw: Math.PI / 2 },
      { x: 8.6, z: 10.5 },
      { x: 8.4, z: 7.1, nextCrosswalkAxis: 'NS' },
      { x: 8.4, z: -7.1 },
      { x: 8.6, z: -10.5 },
      { x: 8.8, z: -48.0, poiKind: 'vending', poiLookYaw: Math.PI / 2 },
      { x: 7.4, z: -48.0 },
      { x: 7.4, z: -10.5 },
      { x: 8.4, z: -7.1, nextCrosswalkAxis: 'NS' },
      { x: 8.4, z: 7.1 },
      { x: 7.4, z: 10.5 },
      { x: 7.4, z: 72.0 },
    ],
  },
  {
    id: 'cit_commuter_04',
    role: 'commuter',
    zone: 'station',
    nightActive: true,
    walkSpeedMs: 1.36,
    heightMeters: 1.60,
    tintHex: 0xffffff,
    startWaypointIndex: 0,
    animPhaseOffsetSec: 1.05,
    waypoints: [
      { x: 23.4, z: 86.5 },
      { x: 25.0, z: 95.5, poiKind: 'bench', poiLookYaw: -Math.PI / 2 },
      { x: 25.8, z: 104.0, poiKind: 'vending', poiLookYaw: Math.PI / 2 },
      { x: 25.0, z: 112.5, poiKind: 'bench', poiLookYaw: -Math.PI / 2 },
      { x: 22.4, z: 114.0 },
      { x: 22.4, z: 86.5 },
      { x: 8.6, z: 81.5 },
      { x: 8.6, z: 54.0 },
      { x: 7.4, z: 54.0 },
      { x: 7.4, z: 81.5 },
    ],
  },
  {
    id: 'cit_commuter_05',
    role: 'commuter',
    zone: 'west_town',
    nightActive: true,
    walkSpeedMs: 1.40,
    heightMeters: 1.67,
    tintHex: 0xffffff,
    startWaypointIndex: 0,
    animPhaseOffsetSec: 0.48,
    waypoints: [
      { x: -172.0, z: -8.8, poiKind: 'meeting', poiLookYaw: 0 },
      { x: -214.0, z: -8.8, poiKind: 'shop', poiLookYaw: Math.PI },
      { x: -252.0, z: -8.8 },
      { x: -252.0, z: 8.8, poiKind: 'shop', poiLookYaw: 0 },
      { x: -210.0, z: 8.8 },
      { x: -172.0, z: 8.8 },
    ],
  },
  {
    id: 'cit_commuter_06',
    role: 'commuter',
    zone: 'central',
    nightActive: true,
    walkSpeedMs: 1.43,
    heightMeters: 1.70,
    tintHex: 0xffffff,
    startWaypointIndex: 2,
    animPhaseOffsetSec: 1.41,
    waypoints: [
      { x: -56.0, z: -8.8 },
      { x: -36.0, z: -8.8, poiKind: 'vending', poiLookYaw: Math.PI },
      { x: -10.5, z: -8.8 },
      { x: -7.1, z: -8.4, nextCrosswalkAxis: 'EW' },
      { x: 7.1, z: -8.4 },
      { x: 10.5, z: -8.8 },
      { x: 52.0, z: -8.8, poiKind: 'shop', poiLookYaw: Math.PI },
      { x: 52.0, z: -7.4 },
      { x: 10.5, z: -7.4 },
      { x: 7.1, z: -8.4, nextCrosswalkAxis: 'EW' },
      { x: -7.1, z: -8.4 },
      { x: -10.5, z: -7.4 },
      { x: -56.0, z: -7.4 },
    ],
  },

  // =========================================================================
  // 7..11: SHOPPER（買い物客 5名：中央市街地店舗通り・居酒屋田舎屋・東側日本商店街）
  // =========================================================================
  {
    id: 'cit_shopper_01',
    role: 'shopper',
    zone: 'central',
    nightActive: true,
    walkSpeedMs: 1.18,
    heightMeters: 1.58,
    tintHex: 0xffffff,
    startWaypointIndex: 0,
    animPhaseOffsetSec: 0.22,
    chatPair: {
      pairId: 'pair_central',
      partnerId: 'cit_caller_01',
      standX: -16.82,
      standZ: -8.6,
      partnerX: -15.58,
      partnerZ: -8.6,
      initialSpeaker: true,
    },
    waypoints: [
      { x: -16.82, z: -8.6, poiKind: 'chat', poiLookYaw: Math.PI / 2 },
      { x: -32.0, z: -8.8, poiKind: 'shop', poiLookYaw: Math.PI },
      { x: -22.0, z: -8.8, poiKind: 'shop', poiLookYaw: Math.PI },
      { x: -10.5, z: -8.8 },
      { x: -7.1, z: -8.4, nextCrosswalkAxis: 'EW' },
      { x: 7.1, z: -8.4 },
      { x: 10.5, z: -8.8 },
      { x: 24.0, z: -8.8, poiKind: 'shop', poiLookYaw: Math.PI },
      { x: 24.0, z: -7.4 },
      { x: 10.5, z: -7.4 },
      { x: 7.1, z: -8.4, nextCrosswalkAxis: 'EW' },
      { x: -7.1, z: -8.4 },
      { x: -10.5, z: -7.4 },
    ],
  },
  {
    id: 'cit_shopper_02',
    role: 'shopper',
    zone: 'central',
    nightActive: true,
    walkSpeedMs: 1.16,
    heightMeters: 1.66,
    tintHex: 0xffffff,
    startWaypointIndex: 1,
    animPhaseOffsetSec: 0.64,
    waypoints: [
      { x: 38.0, z: 8.8, poiKind: 'vending', poiLookYaw: 0 },
      { x: 22.0, z: 8.8, poiKind: 'shop', poiLookYaw: 0 },
      { x: 10.5, z: 8.8 },
      { x: 7.1, z: 8.4, nextCrosswalkAxis: 'EW' },
      { x: -7.1, z: 8.4 },
      { x: -10.5, z: 8.8 },
      { x: -28.0, z: 8.8, poiKind: 'shop', poiLookYaw: 0 },
      { x: -42.0, z: 8.8, poiKind: 'shop', poiLookYaw: 0 },
      { x: -42.0, z: 7.4 },
      { x: -10.5, z: 7.4 },
      { x: -7.1, z: 8.4, nextCrosswalkAxis: 'EW' },
      { x: 7.1, z: 8.4 },
      { x: 10.5, z: 7.4 },
      { x: 38.0, z: 7.4 },
    ],
  },
  {
    id: 'cit_shopper_03',
    role: 'shopper',
    zone: 'east_street',
    nightActive: true,
    walkSpeedMs: 1.15,
    heightMeters: 1.60,
    tintHex: 0xffffff,
    startWaypointIndex: 0,
    animPhaseOffsetSec: 0.88,
    waypoints: [
      { x: 191.2, z: -56.0, poiKind: 'shop', poiLookYaw: -Math.PI / 2 },
      { x: 191.2, z: -34.0, poiKind: 'shop', poiLookYaw: -Math.PI / 2 },
      { x: 191.2, z: -12.0, poiKind: 'shop', poiLookYaw: -Math.PI / 2 },
      { x: 191.2, z: 12.0, poiKind: 'shop', poiLookYaw: -Math.PI / 2 },
      { x: 193.4, z: 18.0, poiKind: 'shop', poiLookYaw: Math.PI / 2 },
      { x: 193.4, z: -6.0, poiKind: 'shop', poiLookYaw: Math.PI / 2 },
      { x: 193.4, z: -30.0, poiKind: 'shop', poiLookYaw: Math.PI / 2 },
      { x: 193.4, z: -56.0 },
    ],
  },
  {
    id: 'cit_shopper_04',
    role: 'shopper',
    zone: 'east_street',
    nightActive: true,
    walkSpeedMs: 1.20,
    heightMeters: 1.75,
    tintHex: 0xffffff,
    startWaypointIndex: 3,
    animPhaseOffsetSec: 0.14,
    waypoints: [
      { x: 193.3, z: 22.0, poiKind: 'shop', poiLookYaw: Math.PI / 2 },
      { x: 193.3, z: 2.0, poiKind: 'shop', poiLookYaw: Math.PI / 2 },
      { x: 193.3, z: -22.0, poiKind: 'shop', poiLookYaw: Math.PI / 2 },
      { x: 193.3, z: -48.0, poiKind: 'shop', poiLookYaw: Math.PI / 2 },
      { x: 191.3, z: -48.0 },
      { x: 191.3, z: -18.0, poiKind: 'shop', poiLookYaw: -Math.PI / 2 },
      { x: 191.3, z: 8.0, poiKind: 'shop', poiLookYaw: -Math.PI / 2 },
      { x: 191.3, z: 22.0 },
    ],
  },
  {
    id: 'cit_shopper_05',
    role: 'shopper',
    zone: 'central',
    nightActive: true,
    walkSpeedMs: 1.14,
    heightMeters: 1.62,
    tintHex: 0xffffff,
    startWaypointIndex: 0,
    animPhaseOffsetSec: 1.22,
    waypoints: [
      { x: -8.8, z: -26.0, poiKind: 'shop', poiLookYaw: -Math.PI / 2 },
      { x: -8.8, z: -14.0, poiKind: 'vending', poiLookYaw: -Math.PI / 2 },
      { x: -8.8, z: -8.8 },
      { x: -24.0, z: -8.8, poiKind: 'shop', poiLookYaw: Math.PI },
      { x: -24.0, z: -7.4 },
      { x: -7.4, z: -7.4 },
      { x: -7.4, z: -26.0 },
    ],
  },

  // =========================================================================
  // 12..16: PARK_VISITOR（公園リラックス 5名：さくら中央公園 噴水・ベンチ・遊具周囲）
  // =========================================================================
  {
    id: 'cit_park_01',
    role: 'park_visitor',
    zone: 'park',
    nightActive: false,
    walkSpeedMs: 1.06,
    heightMeters: 1.66,
    tintHex: 0xffffff,
    startWaypointIndex: 0,
    animPhaseOffsetSec: 0.42,
    chatPair: {
      pairId: 'pair_park',
      partnerId: 'cit_park_02',
      standX: 43.38,
      standZ: -92.2,
      partnerX: 44.62,
      partnerZ: -92.2,
      initialSpeaker: true,
    },
    waypoints: [
      { x: 43.38, z: -92.2, poiKind: 'chat', poiLookYaw: Math.PI / 2 },
      { x: 46.8, z: -102.0, poiKind: 'scenic', poiLookYaw: Math.PI / 2 },
      { x: 49.4, z: -97.6, poiKind: 'bench', poiLookYaw: Math.PI * 0.25 },
      { x: 60.6, z: -97.6, poiKind: 'bench', poiLookYaw: -Math.PI * 0.25 },
      { x: 63.4, z: -102.0, poiKind: 'scenic', poiLookYaw: -Math.PI / 2 },
      { x: 60.6, z: -106.4, poiKind: 'bench', poiLookYaw: -Math.PI * 0.75 },
      { x: 49.4, z: -106.4, poiKind: 'bench', poiLookYaw: Math.PI * 0.75 },
    ],
  },
  {
    id: 'cit_park_02',
    role: 'park_visitor',
    zone: 'park',
    nightActive: false,
    walkSpeedMs: 1.02,
    heightMeters: 1.68,
    tintHex: 0xffffff,
    startWaypointIndex: 0,
    animPhaseOffsetSec: 0.95,
    chatPair: {
      pairId: 'pair_park',
      partnerId: 'cit_park_01',
      standX: 44.62,
      standZ: -92.2,
      partnerX: 43.38,
      partnerZ: -92.2,
      initialSpeaker: false,
    },
    waypoints: [
      { x: 44.62, z: -92.2, poiKind: 'chat', poiLookYaw: -Math.PI / 2 },
      { x: 43.2, z: -103.5, poiKind: 'bench', poiLookYaw: 0 },
      { x: 24.0, z: -102.0, poiKind: 'scenic', poiLookYaw: Math.PI / 2 },
      { x: 41.5, z: -99.8, poiKind: 'bench', poiLookYaw: Math.PI },
      { x: 49.5, z: -95.2, poiKind: 'scenic', poiLookYaw: 0.4 },
    ],
  },
  {
    id: 'cit_park_03',
    role: 'park_visitor',
    zone: 'park',
    nightActive: false,
    walkSpeedMs: 1.08,
    heightMeters: 1.73,
    tintHex: 0xffffff,
    startWaypointIndex: 0,
    animPhaseOffsetSec: 0.18,
    waypoints: [
      { x: 66.8, z: -103.5, poiKind: 'bench', poiLookYaw: 0 },
      { x: 74.0, z: -102.0, poiKind: 'scenic', poiLookYaw: -Math.PI / 2 },
      { x: 81.5, z: -99.8, poiKind: 'bench', poiLookYaw: Math.PI },
      { x: 88.0, z: -92.0 },
      { x: 70.0, z: -88.6, poiKind: 'bench', poiLookYaw: Math.PI },
      { x: 63.0, z: -96.5 },
    ],
  },
  {
    id: 'cit_park_04',
    role: 'park_visitor',
    zone: 'park',
    nightActive: false,
    walkSpeedMs: 1.04,
    heightMeters: 1.56,
    tintHex: 0xffffff,
    startWaypointIndex: 0,
    animPhaseOffsetSec: 1.55,
    waypoints: [
      { x: 40.0, z: -115.4, poiKind: 'bench', poiLookYaw: 0 },
      { x: 61.5, z: -119.0, poiKind: 'vending', poiLookYaw: Math.PI },
      { x: 60.6, z: -106.4, poiKind: 'bench', poiLookYaw: -Math.PI * 0.65 },
      { x: 49.4, z: -106.4, poiKind: 'scenic', poiLookYaw: Math.PI * 0.65 },
      { x: 46.5, z: -115.2 },
    ],
  },
  {
    id: 'cit_park_05',
    role: 'park_visitor',
    zone: 'park',
    nightActive: true,
    walkSpeedMs: 1.12,
    heightMeters: 1.73,
    tintHex: 0xffffff,
    startWaypointIndex: 0,
    animPhaseOffsetSec: 0.77,
    waypoints: [
      { x: 15.2, z: -95.5, poiKind: 'vending', poiLookYaw: -Math.PI / 2 },
      { x: 24.0, z: -88.5, poiKind: 'scenic', poiLookYaw: Math.PI * 0.3 },
      { x: 54.0, z: -88.5, poiKind: 'scenic', poiLookYaw: Math.PI },
      { x: 54.0, z: -95.0, poiKind: 'bench', poiLookYaw: Math.PI },
      { x: 30.0, z: -95.0 },
    ],
  },

  // =========================================================================
  // 17..20: CALLER（スマホ通話・待ち合わせ 4名：駅前広場・中央交差点・大通り脇）
  // =========================================================================
  {
    id: 'cit_caller_01',
    role: 'caller',
    zone: 'central',
    nightActive: true,
    walkSpeedMs: 1.14,
    heightMeters: 1.65,
    tintHex: 0xffffff,
    startWaypointIndex: 0,
    animPhaseOffsetSec: 0.30,
    chatPair: {
      pairId: 'pair_central',
      partnerId: 'cit_shopper_01',
      standX: -15.58,
      standZ: -8.6,
      partnerX: -16.82,
      partnerZ: -8.6,
      initialSpeaker: false,
    },
    waypoints: [
      { x: -15.58, z: -8.6, poiKind: 'chat', poiLookYaw: -Math.PI / 2 },
      { x: -9.0, z: -9.0, poiKind: 'meeting', poiLookYaw: Math.PI * 0.75 },
      { x: -7.1, z: -8.4, nextCrosswalkAxis: 'EW' },
      { x: 7.1, z: -8.4 },
      { x: 9.0, z: -9.0, poiKind: 'meeting', poiLookYaw: -Math.PI * 0.75 },
      { x: 8.4, z: -7.1, nextCrosswalkAxis: 'NS' },
      { x: 8.4, z: 7.1 },
      { x: 9.0, z: 9.0, poiKind: 'meeting', poiLookYaw: -Math.PI * 0.25 },
      { x: 7.1, z: 8.4, nextCrosswalkAxis: 'EW' },
      { x: -7.1, z: 8.4 },
      { x: -9.0, z: 9.0, poiKind: 'meeting', poiLookYaw: Math.PI * 0.25 },
      { x: -8.4, z: 7.1, nextCrosswalkAxis: 'NS' },
      { x: -8.4, z: -7.1 },
    ],
  },
  {
    id: 'cit_caller_02',
    role: 'caller',
    zone: 'station',
    nightActive: true,
    walkSpeedMs: 1.16,
    heightMeters: 1.81,
    tintHex: 0xffffff,
    startWaypointIndex: 0,
    animPhaseOffsetSec: 0.65,
    chatPair: {
      pairId: 'pair_station',
      partnerId: 'cit_commuter_02',
      standX: -23.2,
      standZ: 104.42,
      partnerX: -23.2,
      partnerZ: 103.18,
      initialSpeaker: false,
    },
    waypoints: [
      { x: -23.2, z: 104.42, poiKind: 'chat', poiLookYaw: Math.PI },
      { x: -25.4, z: 110.5, poiKind: 'bench', poiLookYaw: Math.PI / 2 },
      { x: -22.2, z: 113.5, poiKind: 'plaza', poiLookYaw: Math.PI * 0.4 },
      { x: -22.2, z: 94.0, poiKind: 'meeting', poiLookYaw: Math.PI * 0.6 },
      { x: -25.4, z: 97.5, poiKind: 'bench', poiLookYaw: Math.PI / 2 },
    ],
  },
  {
    id: 'cit_caller_03',
    role: 'caller',
    zone: 'central',
    nightActive: true,
    walkSpeedMs: 1.12,
    heightMeters: 1.59,
    tintHex: 0xffffff,
    startWaypointIndex: 4,
    animPhaseOffsetSec: 1.12,
    waypoints: [
      { x: 9.0, z: 9.0, poiKind: 'meeting', poiLookYaw: -Math.PI * 0.25 },
      { x: 8.4, z: 7.1, nextCrosswalkAxis: 'NS' },
      { x: 8.4, z: -7.1 },
      { x: 9.0, z: -9.0, poiKind: 'meeting', poiLookYaw: -Math.PI * 0.75 },
      { x: 7.1, z: -8.4, nextCrosswalkAxis: 'EW' },
      { x: -7.1, z: -8.4 },
      { x: -9.0, z: -9.0, poiKind: 'meeting', poiLookYaw: Math.PI * 0.75 },
      { x: -8.4, z: -7.1, nextCrosswalkAxis: 'NS' },
      { x: -8.4, z: 7.1 },
      { x: -9.0, z: 9.0, poiKind: 'meeting', poiLookYaw: Math.PI * 0.25 },
      { x: -7.1, z: 8.4, nextCrosswalkAxis: 'EW' },
      { x: 7.1, z: 8.4 },
    ],
  },
  {
    id: 'cit_caller_04',
    role: 'caller',
    zone: 'station',
    nightActive: true,
    walkSpeedMs: 1.18,
    heightMeters: 1.68,
    tintHex: 0xffffff,
    startWaypointIndex: 1,
    animPhaseOffsetSec: 0.44,
    waypoints: [
      { x: 24.2, z: 92.5, poiKind: 'meeting', poiLookYaw: -Math.PI / 2 },
      { x: 24.4, z: 106.0, poiKind: 'meeting', poiLookYaw: -Math.PI / 2 },
      { x: 22.4, z: 112.5, poiKind: 'plaza', poiLookYaw: -Math.PI * 0.45 },
      { x: 22.4, z: 92.5 },
    ],
  },

  // =========================================================================
  // 21..24: JOGGER（ジョガー・散歩 4名：公園外周・広い大通り・外周歩道）
  // =========================================================================
  {
    id: 'cit_jogger_01',
    role: 'jogger',
    zone: 'park',
    nightActive: false,
    walkSpeedMs: 1.25,
    jogSpeedMs: 2.68,
    heightMeters: 1.71,
    tintHex: 0xffffff,
    startWaypointIndex: 0,
    animPhaseOffsetSec: 0.15,
    waypoints: [
      { x: 18.5, z: -86.5, poiKind: 'cooldown', poiLookYaw: Math.PI / 2 },
      { x: 55.0, z: -86.5 },
      { x: 92.5, z: -86.5, poiKind: 'cooldown', poiLookYaw: Math.PI },
      { x: 92.5, z: -117.5 },
      { x: 55.0, z: -117.5, poiKind: 'cooldown', poiLookYaw: 0 },
      { x: 18.5, z: -117.5 },
    ],
  },
  {
    id: 'cit_jogger_02',
    role: 'jogger',
    zone: 'central',
    nightActive: true,
    walkSpeedMs: 1.28,
    jogSpeedMs: 2.72,
    heightMeters: 1.83,
    tintHex: 0xffffff,
    startWaypointIndex: 0,
    animPhaseOffsetSec: 0.52,
    waypoints: [
      { x: -64.0, z: 8.6, poiKind: 'cooldown', poiLookYaw: Math.PI / 2 },
      { x: -10.5, z: 8.6 },
      { x: -7.1, z: 8.4, nextCrosswalkAxis: 'EW' },
      { x: 7.1, z: 8.4 },
      { x: 10.5, z: 8.6 },
      { x: 64.0, z: 8.6, poiKind: 'cooldown', poiLookYaw: -Math.PI / 2 },
      { x: 64.0, z: 7.4 },
      { x: 10.5, z: 7.4 },
      { x: 7.1, z: 8.4, nextCrosswalkAxis: 'EW' },
      { x: -7.1, z: 8.4 },
      { x: -10.5, z: 7.4 },
      { x: -64.0, z: 7.4 },
    ],
  },
  {
    id: 'cit_jogger_03',
    role: 'jogger',
    zone: 'central',
    nightActive: true,
    walkSpeedMs: 1.22,
    jogSpeedMs: 2.50,
    heightMeters: 1.61,
    tintHex: 0xffffff,
    startWaypointIndex: 2,
    animPhaseOffsetSec: 0.89,
    waypoints: [
      { x: -8.4, z: -64.0, poiKind: 'cooldown', poiLookYaw: 0 },
      { x: -8.4, z: -10.5 },
      { x: -8.4, z: -7.1, nextCrosswalkAxis: 'NS' },
      { x: -8.4, z: 7.1 },
      { x: -8.4, z: 10.5 },
      { x: -8.4, z: 62.0, poiKind: 'cooldown', poiLookYaw: Math.PI },
      { x: -7.4, z: 62.0 },
      { x: -7.4, z: 10.5 },
      { x: -8.4, z: 7.1, nextCrosswalkAxis: 'NS' },
      { x: -8.4, z: -7.1 },
      { x: -7.4, z: -10.5 },
      { x: -7.4, z: -64.0 },
    ],
  },
  {
    id: 'cit_jogger_04',
    role: 'jogger',
    zone: 'park',
    nightActive: false,
    walkSpeedMs: 1.24,
    jogSpeedMs: 2.58,
    heightMeters: 1.66,
    tintHex: 0xffffff,
    startWaypointIndex: 3,
    animPhaseOffsetSec: 1.33,
    waypoints: [
      { x: 92.5, z: -117.5, poiKind: 'cooldown', poiLookYaw: -Math.PI / 2 },
      { x: 55.0, z: -117.5 },
      { x: 18.5, z: -117.5, poiKind: 'cooldown', poiLookYaw: 0 },
      { x: 18.5, z: -86.5 },
      { x: 55.0, z: -86.5, poiKind: 'cooldown', poiLookYaw: Math.PI },
      { x: 92.5, z: -86.5 },
    ],
  },

  // =========================================================================
  // 25..28: RESIDENT（住宅街の住人 4名：西新都心・中央住宅街区・東商店街連絡通り）
  // =========================================================================
  {
    id: 'cit_resident_01',
    role: 'resident',
    zone: 'central',
    nightActive: false,
    walkSpeedMs: 1.16,
    heightMeters: 1.66,
    tintHex: 0xffffff,
    startWaypointIndex: 0,
    animPhaseOffsetSec: 0.40,
    waypoints: [
      { x: -8.8, z: 54.0 },
      { x: -8.8, z: 24.0, poiKind: 'vending', poiLookYaw: -Math.PI / 2 },
      { x: -8.8, z: 8.8 },
      { x: -30.0, z: 8.8, poiKind: 'shop', poiLookYaw: 0 },
      { x: -30.0, z: 7.4 },
      { x: -7.4, z: 7.4 },
      { x: -7.4, z: 54.0 },
    ],
  },
  {
    id: 'cit_resident_02',
    role: 'resident',
    zone: 'central',
    nightActive: true,
    walkSpeedMs: 1.18,
    heightMeters: 1.69,
    tintHex: 0xffffff,
    startWaypointIndex: 1,
    animPhaseOffsetSec: 0.78,
    waypoints: [
      { x: 8.8, z: -48.0, poiKind: 'vending', poiLookYaw: Math.PI / 2 },
      { x: 8.8, z: -26.0, poiKind: 'shop', poiLookYaw: Math.PI / 2 },
      { x: 8.8, z: -8.8 },
      { x: 34.0, z: -8.8, poiKind: 'shop', poiLookYaw: Math.PI },
      { x: 34.0, z: -7.4 },
      { x: 7.4, z: -7.4 },
      { x: 7.4, z: -48.0 },
    ],
  },
  {
    id: 'cit_resident_03',
    role: 'resident',
    zone: 'west_town',
    nightActive: false,
    walkSpeedMs: 1.15,
    heightMeters: 1.57,
    tintHex: 0xffffff,
    startWaypointIndex: 0,
    animPhaseOffsetSec: 0.25,
    waypoints: [
      { x: -168.0, z: 8.8, poiKind: 'scenic', poiLookYaw: Math.PI },
      { x: -206.0, z: 8.8, poiKind: 'shop', poiLookYaw: 0 },
      { x: -242.0, z: 8.8 },
      { x: -242.0, z: -8.8, poiKind: 'shop', poiLookYaw: Math.PI },
      { x: -196.0, z: -8.8 },
      { x: -168.0, z: -8.8 },
    ],
  },
  {
    id: 'cit_resident_04',
    role: 'resident',
    zone: 'east_street',
    nightActive: true,
    walkSpeedMs: 1.14,
    heightMeters: 1.71,
    tintHex: 0xffffff,
    startWaypointIndex: 1,
    animPhaseOffsetSec: 1.08,
    waypoints: [
      { x: 161.5, z: -54.0 },
      { x: 161.5, z: -18.0, poiKind: 'scenic', poiLookYaw: Math.PI / 2 },
      { x: 161.5, z: 18.0 },
      { x: 161.5, z: 0.0 },
      { x: 176.0, z: 2.2, poiKind: 'shop', poiLookYaw: 0 },
      { x: 176.0, z: -2.2 },
      { x: 161.5, z: -2.2 },
    ],
  },

  // =========================================================================
  // 29..36: PHASE 5-NPC4 増員ルート（自宅周辺住宅街・コンビニ北/南・東側日本寺院＆鳥居参道・公園南西・東側大通り）
  // =========================================================================
  {
    id: 'cit_resident_05',
    role: 'resident',
    zone: 'central',
    nightActive: true,
    walkSpeedMs: 1.14,
    heightMeters: 1.57,
    tintHex: 0xffffff,
    startWaypointIndex: 0,
    animPhaseOffsetSec: 0.32,
    waypoints: [
      { x: -24.0, z: 8.6, poiKind: 'scenic', poiLookYaw: Math.PI },
      { x: -42.0, z: 8.6, poiKind: 'scenic', poiLookYaw: Math.PI },
      { x: -62.0, z: 8.6, poiKind: 'shop', poiLookYaw: 0 },
      { x: -76.0, z: 8.6 },
      { x: -76.0, z: 7.5 },
      { x: -24.0, z: 7.5 },
    ],
  },
  {
    id: 'cit_resident_06',
    role: 'resident',
    zone: 'west_town',
    nightActive: false,
    walkSpeedMs: 1.18,
    heightMeters: 1.76,
    tintHex: 0xffffff,
    startWaypointIndex: 1,
    animPhaseOffsetSec: 0.74,
    waypoints: [
      { x: -56.5, z: -8.6, poiKind: 'scenic', poiLookYaw: 0 },
      { x: -78.0, z: -8.6, poiKind: 'shop', poiLookYaw: Math.PI },
      { x: -108.0, z: -8.6 },
      { x: -108.0, z: -7.5 },
      { x: -56.5, z: -7.5 },
    ],
  },
  {
    id: 'cit_shopper_06',
    role: 'shopper',
    zone: 'central',
    nightActive: true,
    walkSpeedMs: 1.16,
    heightMeters: 1.53,
    tintHex: 0xffffff,
    startWaypointIndex: 0,
    animPhaseOffsetSec: 0.51,
    waypoints: [
      { x: 8.8, z: 69.5, poiKind: 'shop', poiLookYaw: Math.PI / 2 },
      { x: 8.6, z: 79.0 },
      { x: 7.5, z: 79.0 },
      { x: 7.5, z: 44.0 },
      { x: 8.6, z: 44.0 },
      { x: 8.8, z: 58.0, poiKind: 'vending', poiLookYaw: Math.PI / 2 },
    ],
  },
  {
    id: 'cit_shopper_07',
    role: 'shopper',
    zone: 'central',
    nightActive: true,
    walkSpeedMs: 1.2,
    heightMeters: 1.82,
    tintHex: 0xffffff,
    startWaypointIndex: 0,
    animPhaseOffsetSec: 1.12,
    waypoints: [
      { x: -8.8, z: -64.0, poiKind: 'shop', poiLookYaw: -Math.PI / 2 },
      { x: -8.6, z: -76.0 },
      { x: -7.5, z: -76.0 },
      { x: -7.5, z: -64.0 },
    ],
  },
  {
    id: 'cit_temple_01',
    role: 'park_visitor',
    zone: 'east_street',
    nightActive: false,
    walkSpeedMs: 1.04,
    heightMeters: 1.6,
    tintHex: 0xffffff,
    startWaypointIndex: 0,
    animPhaseOffsetSec: 0.19,
    waypoints: [
      { x: 85.0, z: -66.0, poiKind: 'scenic', poiLookYaw: Math.PI / 2 },
      { x: 93.0, z: -66.0 },
      { x: 96.5, z: -66.0 },
      { x: 102.4, z: -66.0, poiKind: 'scenic', poiLookYaw: Math.PI / 2 },
      { x: 102.4, z: -64.7 },
      { x: 96.5, z: -65.4 },
      { x: 91.5, z: -64.6 },
      { x: 85.0, z: -64.6 },
    ],
  },
  {
    id: 'cit_temple_02',
    role: 'resident',
    zone: 'east_street',
    nightActive: true,
    walkSpeedMs: 1.12,
    heightMeters: 1.7,
    tintHex: 0xffffff,
    startWaypointIndex: 1,
    animPhaseOffsetSec: 0.91,
    waypoints: [
      { x: 92.2, z: -66.2, poiKind: 'scenic', poiLookYaw: Math.PI / 2 },
      { x: 92.2, z: -76.0 },
      { x: 90.0, z: -83.5, poiKind: 'scenic', poiLookYaw: -Math.PI / 2 },
      { x: 85.5, z: -83.5 },
      { x: 85.5, z: -71.0 },
      { x: 88.5, z: -66.2 },
    ],
  },
  {
    id: 'cit_park_06',
    role: 'park_visitor',
    zone: 'park',
    nightActive: false,
    walkSpeedMs: 1.06,
    heightMeters: 1.56,
    tintHex: 0xffffff,
    startWaypointIndex: 0,
    animPhaseOffsetSec: 0.63,
    waypoints: [
      { x: 22.5, z: -106.5, poiKind: 'shop', poiLookYaw: -Math.PI / 2 },
      { x: 22.5, z: -91.0, poiKind: 'scenic', poiLookYaw: Math.PI / 2 },
      { x: 22.5, z: -83.8 },
      { x: 42.0, z: -83.8, poiKind: 'scenic', poiLookYaw: 0 },
      { x: 42.0, z: -91.0 },
      { x: 26.5, z: -98.0 },
    ],
  },
  {
    id: 'cit_commuter_07',
    role: 'commuter',
    zone: 'central',
    nightActive: true,
    walkSpeedMs: 1.4,
    heightMeters: 1.84,
    tintHex: 0xffffff,
    startWaypointIndex: 0,
    animPhaseOffsetSec: 1.27,
    waypoints: [
      { x: 16.0, z: -8.6, poiKind: 'meeting', poiLookYaw: 0 },
      { x: 44.0, z: -8.6, poiKind: 'shop', poiLookYaw: Math.PI },
      { x: 76.0, z: -8.6 },
      { x: 76.0, z: -7.5 },
      { x: 16.0, z: -7.5 },
    ],
  },
];
