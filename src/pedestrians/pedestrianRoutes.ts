import type { TrafficAxis } from '../traffic/trafficLights';
import type { PedestrianRole } from './pedestrianCatalog';

export type PedestrianPoiKind =
  | 'shop'
  | 'bench'
  | 'vending'
  | 'plaza'
  | 'scenic'
  | 'meeting'
  | 'cooldown';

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
  /** 店舗前・自販機・公園ベンチ・待ち合わせ広場・景観・ジョグ小休止などの目的地点 */
  poiKind?: PedestrianPoiKind;
  /** 立ち止まって店舗・自販機・噴水・広場等を眺める際に向く基準ヨー角 (rad) */
  poiLookYaw?: number;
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
  /** 目的駆動の巡回ウェイポイント列 */
  waypoints: readonly PedestrianWaypoint[];
}

/**
 * PHASE 5-NPC1: 街全体で目的を持って生活する 28 名の住民 NPC 定義（6ロール × 5エリア）。
 * - 軽量シミュレーション層で常時 28 名を駆動し、プレイヤー周辺 56m 以内の最大 12 名をリアル 3D SkinnedMesh プールで描画。
 * - すべてのウェイポイントは既存歩道・横断歩道・公園園路・駅前広場・東西拡張通り上の安全レーンに配置。
 * - 配列順は `DETERMINISTIC_CITIZEN_RECIPES`（28プロファイル）のロール配分と 1:1 対応。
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
    walkSpeedMs: 1.44,
    heightMeters: 1.76,
    tintHex: 0xffffff,
    startWaypointIndex: 0,
    animPhaseOffsetSec: 0.0,
    waypoints: [
      { x: -9.3, z: 74.0, poiKind: 'meeting', poiLookYaw: 0 },
      { x: -9.3, z: 44.0, poiKind: 'vending', poiLookYaw: -Math.PI / 2 },
      { x: -9.3, z: 24.0 },
      { x: -9.3, z: 10.5 },
      { x: -8.4, z: 7.1, nextCrosswalkAxis: 'NS' },
      { x: -8.4, z: -7.1 },
      { x: -9.3, z: -10.5 },
      { x: -9.3, z: -38.0, poiKind: 'vending', poiLookYaw: -Math.PI / 2 },
      { x: -7.3, z: -38.0 },
      { x: -7.3, z: -10.5 },
      { x: -8.4, z: -7.1, nextCrosswalkAxis: 'NS' },
      { x: -8.4, z: 7.1 },
      { x: -7.3, z: 10.5 },
      { x: -7.3, z: 74.0 },
    ],
  },
  {
    id: 'cit_commuter_02',
    role: 'commuter',
    zone: 'station',
    nightActive: true,
    walkSpeedMs: 1.40,
    heightMeters: 1.62,
    tintHex: 0xffffff,
    startWaypointIndex: 1,
    animPhaseOffsetSec: 0.35,
    waypoints: [
      { x: -24.4, z: 114.5, poiKind: 'plaza', poiLookYaw: Math.PI / 2 },
      { x: -24.4, z: 92.5, poiKind: 'vending', poiLookYaw: -Math.PI / 2 },
      { x: -22.2, z: 83.5 },
      { x: -9.2, z: 81.5 },
      { x: -9.2, z: 44.0 },
      { x: -7.3, z: 44.0 },
      { x: -7.3, z: 81.5 },
      { x: -22.2, z: 86.0 },
      { x: -22.2, z: 114.5 },
    ],
  },
  {
    id: 'cit_commuter_03',
    role: 'commuter',
    zone: 'central',
    nightActive: true,
    walkSpeedMs: 1.48,
    heightMeters: 1.80,
    tintHex: 0xffffff,
    startWaypointIndex: 3,
    animPhaseOffsetSec: 0.72,
    waypoints: [
      { x: 9.3, z: 74.0 },
      { x: 9.3, z: 52.0, poiKind: 'vending', poiLookYaw: Math.PI / 2 },
      { x: 9.3, z: 14.0, poiKind: 'vending', poiLookYaw: Math.PI / 2 },
      { x: 9.3, z: 10.5 },
      { x: 8.4, z: 7.1, nextCrosswalkAxis: 'NS' },
      { x: 8.4, z: -7.1 },
      { x: 9.3, z: -10.5 },
      { x: 9.3, z: -48.0, poiKind: 'vending', poiLookYaw: Math.PI / 2 },
      { x: 7.3, z: -48.0 },
      { x: 7.3, z: -10.5 },
      { x: 8.4, z: -7.1, nextCrosswalkAxis: 'NS' },
      { x: 8.4, z: 7.1 },
      { x: 7.3, z: 10.5 },
      { x: 7.3, z: 74.0 },
    ],
  },
  {
    id: 'cit_commuter_04',
    role: 'commuter',
    zone: 'station',
    nightActive: true,
    walkSpeedMs: 1.38,
    heightMeters: 1.60,
    tintHex: 0xffffff,
    startWaypointIndex: 0,
    animPhaseOffsetSec: 1.05,
    waypoints: [
      { x: 23.4, z: 86.0 },
      { x: 24.4, z: 104.0, poiKind: 'vending', poiLookYaw: Math.PI / 2 },
      { x: 24.4, z: 114.0, poiKind: 'bench', poiLookYaw: -Math.PI / 2 },
      { x: 22.0, z: 114.0 },
      { x: 22.0, z: 86.0 },
      { x: 9.2, z: 81.5 },
      { x: 9.2, z: 52.0 },
      { x: 7.3, z: 52.0 },
      { x: 7.3, z: 81.5 },
    ],
  },
  {
    id: 'cit_commuter_05',
    role: 'commuter',
    zone: 'west_town',
    nightActive: true,
    walkSpeedMs: 1.42,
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
    walkSpeedMs: 1.45,
    heightMeters: 1.70,
    tintHex: 0xffffff,
    startWaypointIndex: 2,
    animPhaseOffsetSec: 1.41,
    waypoints: [
      { x: -56.0, z: -9.4 },
      { x: -36.0, z: -9.4, poiKind: 'vending', poiLookYaw: Math.PI },
      { x: -10.5, z: -9.4 },
      { x: -7.1, z: -8.4, nextCrosswalkAxis: 'EW' },
      { x: 7.1, z: -8.4 },
      { x: 10.5, z: -9.4 },
      { x: 52.0, z: -9.4, poiKind: 'shop', poiLookYaw: Math.PI },
      { x: 52.0, z: -7.3 },
      { x: 10.5, z: -7.3 },
      { x: 7.1, z: -8.4, nextCrosswalkAxis: 'EW' },
      { x: -7.1, z: -8.4 },
      { x: -10.5, z: -7.3 },
      { x: -56.0, z: -7.3 },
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
    waypoints: [
      { x: -34.0, z: -9.5, poiKind: 'shop', poiLookYaw: Math.PI },
      { x: -20.0, z: -9.5, poiKind: 'shop', poiLookYaw: Math.PI },
      { x: -10.5, z: -9.5 },
      { x: -7.1, z: -8.4, nextCrosswalkAxis: 'EW' },
      { x: 7.1, z: -8.4 },
      { x: 10.5, z: -9.5 },
      { x: 24.0, z: -9.5, poiKind: 'shop', poiLookYaw: Math.PI },
      { x: 24.0, z: -7.3 },
      { x: 10.5, z: -7.3 },
      { x: 7.1, z: -8.4, nextCrosswalkAxis: 'EW' },
      { x: -7.1, z: -8.4 },
      { x: -10.5, z: -7.3 },
      { x: -34.0, z: -7.3 },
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
      { x: 38.0, z: 9.5, poiKind: 'vending', poiLookYaw: 0 },
      { x: 22.0, z: 9.5, poiKind: 'shop', poiLookYaw: 0 },
      { x: 10.5, z: 9.5 },
      { x: 7.1, z: 8.4, nextCrosswalkAxis: 'EW' },
      { x: -7.1, z: 8.4 },
      { x: -10.5, z: 9.5 },
      { x: -28.0, z: 9.5, poiKind: 'shop', poiLookYaw: 0 },
      { x: -42.0, z: 9.5, poiKind: 'shop', poiLookYaw: 0 },
      { x: -42.0, z: 7.3 },
      { x: -10.5, z: 7.3 },
      { x: -7.1, z: 8.4, nextCrosswalkAxis: 'EW' },
      { x: 7.1, z: 8.4 },
      { x: 10.5, z: 7.3 },
      { x: 38.0, z: 7.3 },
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
      { x: 191.1, z: -56.0, poiKind: 'shop', poiLookYaw: -Math.PI / 2 },
      { x: 191.1, z: -34.0, poiKind: 'shop', poiLookYaw: -Math.PI / 2 },
      { x: 191.1, z: -12.0, poiKind: 'shop', poiLookYaw: -Math.PI / 2 },
      { x: 191.1, z: 12.0, poiKind: 'shop', poiLookYaw: -Math.PI / 2 },
      { x: 193.5, z: 18.0, poiKind: 'shop', poiLookYaw: Math.PI / 2 },
      { x: 193.5, z: -6.0, poiKind: 'shop', poiLookYaw: Math.PI / 2 },
      { x: 193.5, z: -30.0, poiKind: 'shop', poiLookYaw: Math.PI / 2 },
      { x: 193.5, z: -56.0 },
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
      { x: 193.4, z: 22.0, poiKind: 'shop', poiLookYaw: Math.PI / 2 },
      { x: 193.4, z: 2.0, poiKind: 'shop', poiLookYaw: Math.PI / 2 },
      { x: 193.4, z: -22.0, poiKind: 'shop', poiLookYaw: Math.PI / 2 },
      { x: 193.4, z: -48.0, poiKind: 'shop', poiLookYaw: Math.PI / 2 },
      { x: 191.2, z: -48.0 },
      { x: 191.2, z: -18.0, poiKind: 'shop', poiLookYaw: -Math.PI / 2 },
      { x: 191.2, z: 8.0, poiKind: 'shop', poiLookYaw: -Math.PI / 2 },
      { x: 191.2, z: 22.0 },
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
      { x: -9.4, z: -26.0, poiKind: 'shop', poiLookYaw: -Math.PI / 2 },
      { x: -9.4, z: -14.0, poiKind: 'vending', poiLookYaw: -Math.PI / 2 },
      { x: -9.4, z: -9.4 },
      { x: -24.0, z: -9.4, poiKind: 'shop', poiLookYaw: Math.PI },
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
    waypoints: [
      { x: 46.8, z: -102.0, poiKind: 'scenic', poiLookYaw: Math.PI / 2 },
      { x: 50.2, z: -96.5, poiKind: 'bench', poiLookYaw: Math.PI * 0.25 },
      { x: 59.8, z: -96.5, poiKind: 'bench', poiLookYaw: -Math.PI * 0.25 },
      { x: 63.4, z: -102.0, poiKind: 'scenic', poiLookYaw: -Math.PI / 2 },
      { x: 59.8, z: -107.6, poiKind: 'bench', poiLookYaw: -Math.PI * 0.75 },
      { x: 50.2, z: -107.6, poiKind: 'bench', poiLookYaw: Math.PI * 0.75 },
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
    startWaypointIndex: 1,
    animPhaseOffsetSec: 0.95,
    waypoints: [
      { x: 22.0, z: -102.0, poiKind: 'scenic', poiLookYaw: Math.PI / 2 },
      { x: 42.0, z: -102.0, poiKind: 'bench', poiLookYaw: Math.PI },
      { x: 47.0, z: -102.0 },
      { x: 49.5, z: -95.2, poiKind: 'scenic', poiLookYaw: 0.4 },
      { x: 38.0, z: -95.2, poiKind: 'bench', poiLookYaw: 0 },
      { x: 22.0, z: -95.2 },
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
      { x: 64.0, z: -102.0, poiKind: 'scenic', poiLookYaw: -Math.PI / 2 },
      { x: 74.0, z: -102.0, poiKind: 'bench', poiLookYaw: 0 },
      { x: 88.0, z: -102.0, poiKind: 'scenic', poiLookYaw: -Math.PI / 2 },
      { x: 88.0, z: -92.0 },
      { x: 68.0, z: -87.5, poiKind: 'bench', poiLookYaw: Math.PI },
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
    startWaypointIndex: 2,
    animPhaseOffsetSec: 1.55,
    waypoints: [
      { x: 40.0, z: -116.0, poiKind: 'bench', poiLookYaw: 0 },
      { x: 60.0, z: -117.5, poiKind: 'vending', poiLookYaw: Math.PI },
      { x: 60.0, z: -108.0, poiKind: 'scenic', poiLookYaw: -Math.PI * 0.7 },
      { x: 49.5, z: -108.0, poiKind: 'scenic', poiLookYaw: Math.PI * 0.7 },
      { x: 46.5, z: -115.5 },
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
      { x: 18.0, z: -95.5, poiKind: 'vending', poiLookYaw: -Math.PI / 2 },
      { x: 24.0, z: -87.5, poiKind: 'scenic', poiLookYaw: Math.PI * 0.3 },
      { x: 54.0, z: -87.5, poiKind: 'scenic', poiLookYaw: Math.PI },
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
    waypoints: [
      { x: -9.3, z: 9.3, poiKind: 'meeting', poiLookYaw: Math.PI * 0.25 },
      { x: -8.4, z: 7.1, nextCrosswalkAxis: 'NS' },
      { x: -8.4, z: -7.1 },
      { x: -9.3, z: -9.3, poiKind: 'meeting', poiLookYaw: Math.PI * 0.75 },
      { x: -7.1, z: -8.4, nextCrosswalkAxis: 'EW' },
      { x: 7.1, z: -8.4 },
      { x: 9.3, z: -9.3, poiKind: 'meeting', poiLookYaw: -Math.PI * 0.75 },
      { x: 8.4, z: -7.1, nextCrosswalkAxis: 'NS' },
      { x: 8.4, z: 7.1 },
      { x: 9.3, z: 9.3, poiKind: 'meeting', poiLookYaw: -Math.PI * 0.25 },
      { x: 7.1, z: 8.4, nextCrosswalkAxis: 'EW' },
      { x: -7.1, z: 8.4 },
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
    waypoints: [
      { x: -24.6, z: 98.0, poiKind: 'meeting', poiLookYaw: Math.PI / 2 },
      { x: -24.6, z: 109.0, poiKind: 'meeting', poiLookYaw: Math.PI / 2 },
      { x: -22.2, z: 113.0, poiKind: 'plaza', poiLookYaw: Math.PI * 0.4 },
      { x: -22.2, z: 94.0, poiKind: 'meeting', poiLookYaw: Math.PI * 0.6 },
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
      { x: 9.3, z: 9.3, poiKind: 'meeting', poiLookYaw: -Math.PI * 0.25 },
      { x: 8.4, z: 7.1, nextCrosswalkAxis: 'NS' },
      { x: 8.4, z: -7.1 },
      { x: 9.3, z: -9.3, poiKind: 'meeting', poiLookYaw: -Math.PI * 0.75 },
      { x: 7.1, z: -8.4, nextCrosswalkAxis: 'EW' },
      { x: -7.1, z: -8.4 },
      { x: -9.3, z: -9.3, poiKind: 'meeting', poiLookYaw: Math.PI * 0.75 },
      { x: -8.4, z: -7.1, nextCrosswalkAxis: 'NS' },
      { x: -8.4, z: 7.1 },
      { x: -9.3, z: 9.3, poiKind: 'meeting', poiLookYaw: Math.PI * 0.25 },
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
      { x: 24.4, z: 92.0, poiKind: 'meeting', poiLookYaw: -Math.PI / 2 },
      { x: 24.4, z: 106.0, poiKind: 'meeting', poiLookYaw: -Math.PI / 2 },
      { x: 22.2, z: 112.0, poiKind: 'plaza', poiLookYaw: -Math.PI * 0.45 },
      { x: 22.2, z: 92.0 },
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
    jogSpeedMs: 2.75,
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
      { x: 64.0, z: 7.3 },
      { x: 10.5, z: 7.3 },
      { x: 7.1, z: 8.4, nextCrosswalkAxis: 'EW' },
      { x: -7.1, z: 8.4 },
      { x: -10.5, z: 7.3 },
      { x: -64.0, z: 7.3 },
    ],
  },
  {
    id: 'cit_jogger_03',
    role: 'jogger',
    zone: 'central',
    nightActive: true,
    walkSpeedMs: 1.22,
    jogSpeedMs: 2.52,
    heightMeters: 1.61,
    tintHex: 0xffffff,
    startWaypointIndex: 2,
    animPhaseOffsetSec: 0.89,
    waypoints: [
      { x: -8.6, z: -64.0, poiKind: 'cooldown', poiLookYaw: 0 },
      { x: -8.6, z: -10.5 },
      { x: -8.4, z: -7.1, nextCrosswalkAxis: 'NS' },
      { x: -8.4, z: 7.1 },
      { x: -8.6, z: 10.5 },
      { x: -8.6, z: 62.0, poiKind: 'cooldown', poiLookYaw: Math.PI },
      { x: -7.3, z: 62.0 },
      { x: -7.3, z: 10.5 },
      { x: -8.4, z: 7.1, nextCrosswalkAxis: 'NS' },
      { x: -8.4, z: -7.1 },
      { x: -7.3, z: -10.5 },
      { x: -7.3, z: -64.0 },
    ],
  },
  {
    id: 'cit_jogger_04',
    role: 'jogger',
    zone: 'park',
    nightActive: false,
    walkSpeedMs: 1.24,
    jogSpeedMs: 2.60,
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
      { x: -9.5, z: 54.0 },
      { x: -9.5, z: 26.0, poiKind: 'vending', poiLookYaw: -Math.PI / 2 },
      { x: -9.5, z: 9.5 },
      { x: -30.0, z: 9.5, poiKind: 'shop', poiLookYaw: 0 },
      { x: -30.0, z: 7.3 },
      { x: -7.3, z: 7.3 },
      { x: -7.3, z: 54.0 },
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
      { x: 9.5, z: -56.0, poiKind: 'vending', poiLookYaw: Math.PI / 2 },
      { x: 9.5, z: -26.0, poiKind: 'shop', poiLookYaw: Math.PI / 2 },
      { x: 9.5, z: -9.5 },
      { x: 34.0, z: -9.5, poiKind: 'shop', poiLookYaw: Math.PI },
      { x: 34.0, z: -7.3 },
      { x: 7.3, z: -7.3 },
      { x: 7.3, z: -56.0 },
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
];
