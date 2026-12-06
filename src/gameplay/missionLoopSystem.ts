import * as THREE from 'three';
import {
  createDefaultProgression,
  type CustomHornId,
  type CustomPaintId,
  type MissionProgressRecord,
} from '../systems/saveSystem';
import type { CustomVehiclePaintSpec, VehicleController } from '../vehicle';
import type { CollisionWorld } from '../world/collisionWorld';
import { formatYen, type WalletSystem } from './wallet';

export type ActiveMissionKind = 'none' | 'delivery' | 'bus';
export type MissionDifficulty = 'easy' | 'normal' | 'hard';
export type MissionToastTone = 'mission' | 'reward' | 'unlock' | 'warn';
export type MissionModalTab = 'missions' | 'unlocks' | 'stats';

export interface MissionMinimapTarget {
  active: boolean;
  x: number;
  z: number;
  kind: 'delivery' | 'bus_stop' | 'bus_pickup';
}

export interface MissionWaypointDef {
  readonly id: string;
  readonly label: string;
  readonly x: number;
  readonly z: number;
}

export interface DeliveryMissionDef {
  readonly id: string;
  readonly title: string;
  readonly subtitle: string;
  readonly difficulty: MissionDifficulty;
  readonly timeLimitSec: number;
  readonly checkpointRewardYen: number;
  readonly clearBonusYen: number;
  readonly timeBonusPerSecYen: number;
  readonly maxTimeBonusYen: number;
  readonly waypoints: readonly MissionWaypointDef[];
}

export interface BusMissionDef {
  readonly id: string;
  readonly title: string;
  readonly subtitle: string;
  readonly difficulty: MissionDifficulty;
  readonly timeLimitSec: number;
  readonly stopHoldSec: number;
  readonly stopRewardYen: number;
  readonly clearBonusYen: number;
  readonly safeDriveBonusYen: number;
  readonly timeBonusPerSecYen: number;
  readonly maxTimeBonusYen: number;
  readonly stops: readonly MissionWaypointDef[];
}

export interface CustomPaintCatalogItem {
  readonly id: CustomPaintId;
  readonly unlockItemId: string | null;
  readonly name: string;
  readonly subtitle: string;
  readonly priceYen: number;
  readonly swatchHex: string;
  readonly spec: CustomVehiclePaintSpec | null;
}

export interface CustomHornCatalogItem {
  readonly id: CustomHornId;
  readonly unlockItemId: string | null;
  readonly name: string;
  readonly subtitle: string;
  readonly priceYen: number;
}

export interface CityRankDef {
  readonly level: number;
  readonly title: string;
  readonly badge: string;
  readonly minClears: number;
  readonly minEarnedYen: number;
}

export interface AchievementBadgeView {
  readonly id: string;
  readonly icon: string;
  readonly title: string;
  readonly desc: string;
  readonly unlocked: boolean;
}

export interface MissionLoopStatusSnapshot {
  modalOpen: boolean;
  activeMissionKind: ActiveMissionKind;
  activeMissionId: string | null;
  activeMissionTitle: string;
  nextDestinationLabel: string;
  currentStepIndex: number;
  totalSteps: number;
  remainingSec: number;
  /** バスミッション開始時にバス未乗車のため最寄りバスへ誘導中か */
  awaitingBusBoard: boolean;
  /** バス停乗降ゲージ進捗 (0..1) */
  busStopProgress01: number;
  /** 現在バス停ゾーン内に進入済みか（減速・停車案内用） */
  inBusStopZone: boolean;
  /** 目的地までの現在水平距離 (m) */
  distanceToTargetMeters: number;
  /** 戦績・シティランク */
  deliveryClears: number;
  busClears: number;
  timeAttackClears: number;
  totalClears: number;
  totalEarnedYen: number;
  bestTimeAttackMs: number | null;
  cityRankLevel: number;
  cityRankTitle: string;
  cityRankBadge: string;
  nextRankTitle: string | null;
  nextRankProgress01: number;
  /** アンロック＆カスタム選択状態 */
  unlockedItemIds: readonly string[];
  selectedPaintId: CustomPaintId;
  selectedHornId: CustomHornId;
  hasCarDeliveryPerk: boolean;
  achievements: readonly AchievementBadgeView[];
  /** 通知トースト */
  toastMessage: string | null;
  toastSubText: string | null;
  toastTone: MissionToastTone;
}

export interface MissionLoopTickResult {
  stateChanged: boolean;
  event:
    | 'none'
    | 'bus_boarded'
    | 'delivery_checkpoint'
    | 'delivery_complete'
    | 'bus_stop_complete'
    | 'bus_complete'
    | 'mission_timeout';
  rewardYen: number;
  rankedUp: boolean;
}

export const CAR_DELIVERY_PERK_ITEM_ID = 'perk_car_delivery';
export const CAR_DELIVERY_PERK_PRICE_YEN = 2500;

export const BUS_VEHICLE_IDS: ReadonlySet<string> = new Set([
  'veh_city_bus_station',
  'veh_tourist_bus_station',
]);

export function isBusVehicle(vc: VehicleController | null): boolean {
  return vc !== null && BUS_VEHICLE_IDS.has(vc.getId());
}

/**
 * PHASE 5-LOOP1: 既存ランドマーク（コンビニ2店舗・自宅前・駅前広場・公園売店・寺院鳥居・商店街・西新都心）を
 * 安全な歩道／駐車場／広場座標で結ぶデリバリー配達ルート3種。
 */
export const DELIVERY_MISSIONS: readonly DeliveryMissionDef[] = [
  {
    id: 'delivery_city_express',
    title: '街なかクイック配達',
    subtitle: 'コンビニ・自宅地区・駅前を結ぶ入門ルート（徒歩/自転車/車OK）',
    difficulty: 'easy',
    timeLimitSec: 150,
    checkpointRewardYen: 250,
    clearBonusYen: 600,
    timeBonusPerSecYen: 5,
    maxTimeBonusYen: 450,
    waypoints: [
      { id: 'del_konbini_n', label: '北通りコンビニ前', x: -14.2, z: -58.0 },
      { id: 'del_home_front', label: '西ニュータウン自宅前', x: -42.5, z: -11.8 },
      { id: 'del_station_plaza', label: '中央駅南口広場', x: -22.5, z: 96.0 },
    ],
  },
  {
    id: 'delivery_sakura_temple',
    title: '公園＆寺院フード配達',
    subtitle: '南コンビニから公園売店・日本寺院・東商店街へ届ける人気便',
    difficulty: 'normal',
    timeLimitSec: 195,
    checkpointRewardYen: 300,
    clearBonusYen: 950,
    timeBonusPerSecYen: 6,
    maxTimeBonusYen: 600,
    waypoints: [
      { id: 'del_konbini_s', label: '南通りコンビニ前', x: 14.2, z: 69.5 },
      { id: 'del_park_stand', label: 'さくら中央公園・売店前', x: 22.5, z: -104.5 },
      { id: 'del_temple_torii', label: '東側・日本寺院 鳥居前', x: 91.5, z: -66.0 },
      { id: 'del_east_street', label: '東側・日本商店街入口', x: 161.5, z: -4.0 },
    ],
  },
  {
    id: 'delivery_grand_tour',
    title: '広域エクスプレス便',
    subtitle: '西側新都心から寺院・両コンビニを横断する高報酬ロング便',
    difficulty: 'hard',
    timeLimitSec: 210,
    checkpointRewardYen: 350,
    clearBonusYen: 1200,
    timeBonusPerSecYen: 8,
    maxTimeBonusYen: 800,
    waypoints: [
      { id: 'del_west_ave', label: '西側・新都心大通り', x: -196.0, z: -4.5 },
      { id: 'del_konbini_n2', label: '北通りコンビニ前', x: -14.2, z: -58.0 },
      { id: 'del_temple_torii2', label: '東側・日本寺院 鳥居前', x: 91.5, z: -66.0 },
      { id: 'del_konbini_s2', label: '南通りコンビニ前', x: 14.2, z: 69.5 },
    ],
  },
];

/**
 * PHASE 5-LOOP1: 路線バス／観光バス専用 安全停車運行コース2種（全停留所は広い幹線・外周・ロータリー上に配置）。
 */
export const BUS_MISSIONS: readonly BusMissionDef[] = [
  {
    id: 'bus_city_loop',
    title: '市内循環バス運行',
    subtitle: '駅前・両コンビニ・さくら公園前を巡る全4停留所の定時路線',
    difficulty: 'normal',
    timeLimitSec: 240,
    stopHoldSec: 1.5,
    stopRewardYen: 400,
    clearBonusYen: 1000,
    safeDriveBonusYen: 400,
    timeBonusPerSecYen: 4,
    maxTimeBonusYen: 400,
    stops: [
      { id: 'bus_stop_station_e', label: '中央駅南口バスターミナル', x: 17.4, z: 96.5 },
      { id: 'bus_stop_konbini_s', label: '南通りコンビニ前バス停', x: 3.4, z: 68.0 },
      { id: 'bus_stop_park_n', label: 'さくら中央公園前バス停', x: 55.0, z: -130.5 },
      { id: 'bus_stop_konbini_n', label: '北通りコンビニ前バス停', x: -3.4, z: -58.0 },
    ],
  },
  {
    id: 'bus_scenic_tour',
    title: '観光シャトル巡回コース',
    subtitle: '駅前・商店街連絡口・公園東口・西ニュータウン・新都心の全5停',
    difficulty: 'hard',
    timeLimitSec: 300,
    stopHoldSec: 1.5,
    stopRewardYen: 420,
    clearBonusYen: 1200,
    safeDriveBonusYen: 500,
    timeBonusPerSecYen: 4,
    maxTimeBonusYen: 500,
    stops: [
      { id: 'bus_tour_station_w', label: '中央駅南口（西のりば）', x: -17.4, z: 96.5 },
      { id: 'bus_tour_east_jct', label: '東大通り・商店街連絡口', x: 130.5, z: 0.0 },
      { id: 'bus_tour_park_e', label: 'さくら公園・東口前', x: 88.0, z: -130.5 },
      { id: 'bus_tour_home_ave', label: '西大通り・マイホーム地区前', x: -48.8, z: -3.2 },
      { id: 'bus_tour_west_term', label: '西側・新都心ターミナル', x: -188.0, z: -3.5 },
    ],
  },
];

/** PHASE 5-LOOP1: 愛車カスタムペイント（既存ボディマテリアルのみ安全変更・VRAM増加 0） */
export const CUSTOM_PAINT_CATALOG: readonly CustomPaintCatalogItem[] = [
  {
    id: 'default',
    unlockItemId: null,
    name: '純正カラー',
    subtitle: 'メーカー標準仕上げ',
    priceYen: 0,
    swatchHex: '#94a3b8',
    spec: null,
  },
  {
    id: 'midnight_blue',
    unlockItemId: 'paint_midnight_blue',
    name: 'ミッドナイトブルー',
    subtitle: '深い濃紺メタリック',
    priceYen: 1200,
    swatchHex: '#18346b',
    spec: { colorHex: 0x163166, roughness: 0.24, metalness: 0.72 },
  },
  {
    id: 'crimson_red',
    unlockItemId: 'paint_crimson_red',
    name: 'クリムゾンレッド',
    subtitle: '艶やかな深紅スポーツ塗装',
    priceYen: 1500,
    swatchHex: '#b91c1c',
    spec: { colorHex: 0xa81624, roughness: 0.22, metalness: 0.62 },
  },
  {
    id: 'pearl_white',
    unlockItemId: 'paint_pearl_white',
    name: 'パールホワイト',
    subtitle: '上品な光沢の真珠白',
    priceYen: 1800,
    swatchHex: '#f1f5f9',
    spec: { colorHex: 0xedf2f7, roughness: 0.18, metalness: 0.36 },
  },
  {
    id: 'emerald_green',
    unlockItemId: 'paint_emerald_green',
    name: 'ブリティッシュグリーン',
    subtitle: '格調高い深緑メタリック',
    priceYen: 2000,
    swatchHex: '#0f5c43',
    spec: { colorHex: 0x0f513c, roughness: 0.23, metalness: 0.68 },
  },
  {
    id: 'champagne_gold',
    unlockItemId: 'paint_champagne_gold',
    name: 'シャンパンゴールド',
    subtitle: '洗練されたプレミアム金塗装',
    priceYen: 2400,
    swatchHex: '#d4b06a',
    spec: { colorHex: 0xc9a45c, roughness: 0.21, metalness: 0.78 },
  },
  {
    id: 'matte_black',
    unlockItemId: 'paint_matte_black',
    name: 'マットブラック',
    subtitle: '精悍な艶消しステルス塗装',
    priceYen: 2800,
    swatchHex: '#1e2229',
    spec: { colorHex: 0x1a1d22, roughness: 0.72, metalness: 0.18 },
  },
];

/** PHASE 5-LOOP1: 軽量 Web Audio スペシャルホーン（イベント時ワンショット再生） */
export const CUSTOM_HORN_CATALOG: readonly CustomHornCatalogItem[] = [
  {
    id: 'standard',
    unlockItemId: null,
    name: '標準ホーン',
    subtitle: '各車種の純正クラクション',
    priceYen: 0,
  },
  {
    id: 'sports',
    unlockItemId: 'horn_sports',
    name: 'スポーツデュアル',
    subtitle: '抜けの良い高音ツインホーン',
    priceYen: 800,
  },
  {
    id: 'retro',
    unlockItemId: 'horn_retro',
    name: 'レトロクラシカル',
    subtitle: '温かみのあるヴィンテージ音色',
    priceYen: 1000,
  },
  {
    id: 'melody',
    unlockItemId: 'horn_melody',
    name: 'ファンファーレ3音',
    subtitle: '軽快な3音メロディホーン',
    priceYen: 1600,
  },
];

/** PHASE 5-LOOP1: シティランク（称号）テーブル */
export const CITY_RANKS: readonly CityRankDef[] = [
  { level: 1, title: 'ルーキー', badge: '🌱', minClears: 0, minEarnedYen: 0 },
  { level: 2, title: 'ストリート配達員', badge: '📦', minClears: 2, minEarnedYen: 2500 },
  { level: 3, title: '街のベテラン運転手', badge: '🚌', minClears: 5, minEarnedYen: 7500 },
  { level: 4, title: 'シティプロフェッショナル', badge: '⭐', minClears: 10, minEarnedYen: 16000 },
  { level: 5, title: 'シティマスター', badge: '👑', minClears: 18, minEarnedYen: 30000 },
];

export function getCustomPaintSpec(paintId: CustomPaintId): CustomVehiclePaintSpec | null {
  for (let i = 0; i < CUSTOM_PAINT_CATALOG.length; i += 1) {
    if (CUSTOM_PAINT_CATALOG[i].id === paintId) {
      return CUSTOM_PAINT_CATALOG[i].spec;
    }
  }
  return null;
}

export function getCustomPaintLabel(paintId: CustomPaintId): string {
  for (let i = 0; i < CUSTOM_PAINT_CATALOG.length; i += 1) {
    if (CUSTOM_PAINT_CATALOG[i].id === paintId) {
      return CUSTOM_PAINT_CATALOG[i].name;
    }
  }
  return '純正カラー';
}

export function computeCityRank(
  totalClears: number,
  totalEarnedYen: number,
): { current: CityRankDef; next: CityRankDef | null; progress01: number } {
  let idx = 0;
  for (let i = CITY_RANKS.length - 1; i >= 0; i -= 1) {
    const r = CITY_RANKS[i];
    if (totalClears >= r.minClears || totalEarnedYen >= r.minEarnedYen) {
      idx = i;
      break;
    }
  }
  const current = CITY_RANKS[idx];
  const next = idx + 1 < CITY_RANKS.length ? CITY_RANKS[idx + 1] : null;
  if (!next) {
    return { current, next: null, progress01: 1 };
  }
  const clearProg = next.minClears > 0 ? Math.min(1, totalClears / next.minClears) : 1;
  const earnProg = next.minEarnedYen > 0 ? Math.min(1, totalEarnedYen / next.minEarnedYen) : 1;
  return { current, next, progress01: Math.max(clearProg, earnProg) };
}

const DELIVERY_ARRIVAL_RADIUS = 5.8;
const DELIVERY_ARRIVAL_RADIUS_SQ = DELIVERY_ARRIVAL_RADIUS * DELIVERY_ARRIVAL_RADIUS;
const BUS_STOP_RADIUS = 7.6;
const BUS_STOP_RADIUS_SQ = BUS_STOP_RADIUS * BUS_STOP_RADIUS;
const BUS_MAX_BOARDING_SPEED_MS = 1.2; // 約 4.3 km/h 以下で乗降カウント進行

const BEACON_COLOR_DELIVERY_RING = 0xf59e0b;
const BEACON_COLOR_DELIVERY_PILLAR = 0xfde047;
const BEACON_COLOR_BUS_RING = 0x10b981;
const BEACON_COLOR_BUS_PILLAR = 0x6ee7b7;
const BEACON_COLOR_BUS_PICKUP_RING = 0x38bdf8;
const BEACON_COLOR_BUS_PICKUP_PILLAR = 0x7dd3fc;

/**
 * PHASE 5-LOOP1: 統合ミッション（デリバリー配達・路線バス運行・タイムアタック報酬連携）＆
 * アンロック特典（カスタムペイント・マイカー呼び出し・スペシャルホーン・シティランク）管理システム。
 *
 * - 3D 目標ビーコンは共有ジオメトリ1組（回転リング＋半透明光柱、計 2 DC・非稼働時 0 DC・castShadow=false）。
 * - 毎フレームの update() / fillMinimapTarget() は完全ゼロアロケーション・レイキャスト 0。
 */
export class MissionLoopSystem {
  private readonly scene: THREE.Scene;
  private readonly collisionWorld: CollisionWorld;

  // 共有 3D 目標ビーコン（初期化時1回生成・2 DC・castShadow = false）
  private readonly beaconRoot: THREE.Group;
  private readonly ringGeo: THREE.TorusGeometry;
  private readonly pillarGeo: THREE.CylinderGeometry;
  private readonly ringMat: THREE.MeshBasicMaterial;
  private readonly pillarMat: THREE.MeshBasicMaterial;
  private readonly ringMesh: THREE.Mesh;
  private readonly pillarMesh: THREE.Mesh;

  // 永続進行データ
  private progression: MissionProgressRecord;
  private readonly unlockedSet = new Set<string>();
  private modalOpen = false;

  // アクティブミッション状態（排他制御：同時1つのみ）
  private activeKind: ActiveMissionKind = 'none';
  private activeDelivery: DeliveryMissionDef | null = null;
  private activeBus: BusMissionDef | null = null;
  private currentStepIndex = 0;
  private remainingSec = 0;
  private awaitingBusBoard = false;
  private busStopHoldSec = 0;
  private inBusStopZone = false;
  private targetX = 0;
  private targetZ = 0;
  private targetLabel = '';
  private distanceToTargetMeters = 0;
  private animTime = 0;

  // 軽量通知トースト
  private toastMessage: string | null = null;
  private toastSubText: string | null = null;
  private toastTone: MissionToastTone = 'mission';
  private toastUntilMs = 0;

  private readonly tempBusPos = new THREE.Vector3();

  constructor(
    scene: THREE.Scene,
    collisionWorld: CollisionWorld,
    initialProgression?: MissionProgressRecord,
    fallbackWalletBalance = 1000,
  ) {
    this.scene = scene;
    this.collisionWorld = collisionWorld;
    this.progression = initialProgression
      ? {
          ...initialProgression,
          unlockedItemIds: [...initialProgression.unlockedItemIds],
        }
      : createDefaultProgression(fallbackWalletBalance);

    this.rebuildUnlockedSet();

    // 3D 目標ビーコン（共有ジオメトリ1組: 地面回転リング＋半透明光柱、castShadow = false）
    this.beaconRoot = new THREE.Group();
    this.beaconRoot.name = 'MissionTargetBeaconRoot';
    this.beaconRoot.visible = false;

    this.ringGeo = new THREE.TorusGeometry(2.8, 0.14, 10, 36);
    this.ringGeo.rotateX(Math.PI * 0.5);
    this.ringMat = new THREE.MeshBasicMaterial({
      color: BEACON_COLOR_DELIVERY_RING,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.ringMesh = new THREE.Mesh(this.ringGeo, this.ringMat);
    this.ringMesh.position.set(0, 0.24, 0);
    this.ringMesh.castShadow = false;
    this.ringMesh.receiveShadow = false;

    this.pillarGeo = new THREE.CylinderGeometry(0.42, 1.55, 28.0, 14, 1, true);
    this.pillarMat = new THREE.MeshBasicMaterial({
      color: BEACON_COLOR_DELIVERY_PILLAR,
      transparent: true,
      opacity: 0.22,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.pillarMesh = new THREE.Mesh(this.pillarGeo, this.pillarMat);
    this.pillarMesh.position.set(0, 14.0, 0);
    this.pillarMesh.castShadow = false;
    this.pillarMesh.receiveShadow = false;

    this.beaconRoot.add(this.ringMesh, this.pillarMesh);
    this.scene.add(this.beaconRoot);
  }

  public isModalOpen(): boolean {
    return this.modalOpen;
  }

  public openModal(): void {
    this.modalOpen = true;
  }

  public closeModal(): void {
    this.modalOpen = false;
  }

  public toggleModal(): boolean {
    this.modalOpen = !this.modalOpen;
    return this.modalOpen;
  }

  public isActive(): boolean {
    return this.activeKind !== 'none';
  }

  public getSelectedPaintId(): CustomPaintId {
    return this.progression.selectedPaintId;
  }

  public getSelectedHornId(): CustomHornId {
    return this.progression.selectedHornId;
  }

  public hasCarDeliveryPerk(): boolean {
    return this.unlockedSet.has(CAR_DELIVERY_PERK_ITEM_ID);
  }

  public exportProgression(currentWalletBalance: number): MissionProgressRecord {
    this.progression.walletBalance = Math.max(0, Math.floor(currentWalletBalance));
    return {
      walletBalance: this.progression.walletBalance,
      totalEarnedYen: this.progression.totalEarnedYen,
      deliveryClears: this.progression.deliveryClears,
      busClears: this.progression.busClears,
      timeAttackClears: this.progression.timeAttackClears,
      bestTimeAttackMs: this.progression.bestTimeAttackMs,
      unlockedItemIds: Array.from(this.unlockedSet),
      selectedPaintId: this.progression.selectedPaintId,
      selectedHornId: this.progression.selectedHornId,
    };
  }

  public showToast(
    message: string,
    subText: string | null = null,
    tone: MissionToastTone = 'mission',
    durationMs = 3600,
  ): void {
    this.toastMessage = message;
    this.toastSubText = subText;
    this.toastTone = tone;
    this.toastUntilMs = performance.now() + durationMs;
  }

  /** デリバリー配達ミッションを開始する（排他制御：既存ミッションを上書き切替） */
  public startDeliveryMission(missionId: string): boolean {
    const def = DELIVERY_MISSIONS.find((m) => m.id === missionId);
    if (!def || def.waypoints.length === 0) return false;

    this.activeKind = 'delivery';
    this.activeDelivery = def;
    this.activeBus = null;
    this.currentStepIndex = 0;
    this.remainingSec = def.timeLimitSec;
    this.awaitingBusBoard = false;
    this.busStopHoldSec = 0;
    this.inBusStopZone = false;
    this.modalOpen = false;

    this.applyCurrentBeaconTarget();
    this.showToast(
      `📦 配達開始：${def.title}`,
      `次の目的地：${def.waypoints[0].label}（全${def.waypoints.length}箇所）`,
      'mission',
      3800,
    );
    return true;
  }

  /** 路線バス／観光バス運行ミッションを開始する（バス未乗車なら最寄りバスへ誘導し乗車で自動開始） */
  public startBusMission(
    missionId: string,
    activeVehicle: VehicleController | null,
    vehicleControllers: readonly VehicleController[],
    actorX: number,
    actorZ: number,
  ): boolean {
    const def = BUS_MISSIONS.find((m) => m.id === missionId);
    if (!def || def.stops.length === 0) return false;

    this.activeKind = 'bus';
    this.activeDelivery = null;
    this.activeBus = def;
    this.currentStepIndex = 0;
    this.remainingSec = def.timeLimitSec;
    this.busStopHoldSec = 0;
    this.inBusStopZone = false;
    this.modalOpen = false;

    if (isBusVehicle(activeVehicle)) {
      this.awaitingBusBoard = false;
      this.applyCurrentBeaconTarget();
      this.showToast(
        `🚌 バス運行開始：${def.title}`,
        `最初の停留所：${def.stops[0].label} で1.5秒安全停車しよう`,
        'mission',
        4000,
      );
    } else {
      this.awaitingBusBoard = true;
      this.pointBeaconToNearestBus(vehicleControllers, actorX, actorZ);
      this.showToast(
        `🚌 ${def.title} を受注しました`,
        '青いビーコンの路線バス／観光バスに乗車すると運行開始します',
        'mission',
        4200,
      );
    }
    return true;
  }

  /** アクティブなミッションを安全に中断する */
  public abortActiveMission(silent = false, reasonText?: string): boolean {
    if (this.activeKind === 'none') return false;
    const prevTitle = this.getActiveMissionTitle();
    this.clearActiveMissionState();
    if (!silent) {
      this.showToast(
        `ミッション中断：${prevTitle}`,
        reasonText ?? 'いつでもミッションメニューから再挑戦できます',
        'warn',
        3000,
      );
    }
    return true;
  }

  /** タイムアタック開始時の排他中断 */
  public abortForTimeAttack(): boolean {
    return this.abortActiveMission(
      false,
      'タイムアタック開始のため進行中ミッションを中断しました',
    );
  }

  /**
   * 既存タイムアタック（timeAttack.ts）のゴール完了を報酬・ベスト記録・シティランクへ連携する。
   */
  public recordTimeAttackClear(
    clearTimeMs: number,
    isNewRecord: boolean,
    wallet: WalletSystem,
  ): { rewardYen: number; rankedUp: boolean; newRankTitle: string } {
    const prevRank = computeCityRank(
      this.getTotalClears(),
      this.progression.totalEarnedYen,
    ).current.level;

    const baseReward = 900;
    const recordBonus = isNewRecord ? 500 : 0;
    const speedBonus = clearTimeMs <= 65000 ? 400 : clearTimeMs <= 85000 ? 200 : 0;
    const totalReward = baseReward + recordBonus + speedBonus;

    wallet.addBonus(totalReward);
    this.progression.walletBalance = wallet.getBalance();
    this.progression.totalEarnedYen += totalReward;
    this.progression.timeAttackClears += 1;
    if (
      this.progression.bestTimeAttackMs === null ||
      clearTimeMs < this.progression.bestTimeAttackMs
    ) {
      this.progression.bestTimeAttackMs = Math.round(clearTimeMs);
    }

    const nextRank = computeCityRank(
      this.getTotalClears(),
      this.progression.totalEarnedYen,
    ).current;
    const rankedUp = nextRank.level > prevRank;

    if (rankedUp) {
      this.showToast(
        `🏆 ランクアップ！ ${nextRank.badge} ${nextRank.title}`,
        `タイムアタック報酬 +${formatYen(totalReward)} 獲得！`,
        'reward',
        4600,
      );
    } else {
      const detail = isNewRecord
        ? `新記録ボーナス含む（完走 ${formatYen(baseReward)} + 新記録 ${formatYen(recordBonus)}${speedBonus > 0 ? ` + 速達 ${formatYen(speedBonus)}` : ''}）`
        : `完走報酬 ${formatYen(baseReward)}${speedBonus > 0 ? ` + 速達ボーナス ${formatYen(speedBonus)}` : ''}`;
      this.showToast(
        `🏁 タイムアタック報酬 +${formatYen(totalReward)}！`,
        detail,
        'reward',
        4200,
      );
    }
    return { rewardYen: totalReward, rankedUp, newRankTitle: nextRank.title };
  }

  /**
   * 毎フレーム更新（完全ゼロアロケーション・レイキャスト 0）。
   * - 3D ビーコン回転＆脈動
   * - 配達到着判定／バス停車乗降ゲージ進行／タイムアップ判定
   */
  public update(
    dt: number,
    actorX: number,
    actorZ: number,
    isDriving: boolean,
    activeVehicle: VehicleController | null,
    vehicleControllers: readonly VehicleController[],
    wallet: WalletSystem,
    out: MissionLoopTickResult,
  ): MissionLoopTickResult {
    const clampedDt = Math.min(dt, 0.05);
    this.animTime += clampedDt;
    out.stateChanged = false;
    out.event = 'none';
    out.rewardYen = 0;
    out.rankedUp = false;

    if (this.toastMessage !== null && performance.now() > this.toastUntilMs) {
      this.toastMessage = null;
      this.toastSubText = null;
      out.stateChanged = true;
    }

    if (this.activeKind === 'none') {
      if (this.beaconRoot.visible) {
        this.beaconRoot.visible = false;
      }
      return out;
    }

    // 3D 目標ビーコンアニメーション（ゼロアロケーション）
    if (this.beaconRoot.visible) {
      const pulse = 0.5 + 0.5 * Math.sin(this.animTime * 4.4);
      this.ringMesh.rotation.y = this.animTime * 1.45;
      const baseRingScale =
        this.activeKind === 'bus' && !this.awaitingBusBoard ? 1.48 : 1.05;
      const ringScale = baseRingScale * (0.96 + pulse * 0.08);
      this.ringMesh.scale.set(ringScale, 1, ringScale);
      this.ringMat.opacity = 0.72 + pulse * 0.24;
      this.pillarMat.opacity = 0.16 + pulse * 0.12;
    }

    // バスミッション: 乗車待ち状態からバスへ乗車したら自動で運行開始！
    if (this.activeKind === 'bus' && this.activeBus) {
      if (this.awaitingBusBoard) {
        if (isDriving && isBusVehicle(activeVehicle)) {
          this.awaitingBusBoard = false;
          this.busStopHoldSec = 0;
          this.inBusStopZone = false;
          this.applyCurrentBeaconTarget();
          this.showToast(
            `🚌 運行スタート！ ${this.activeBus.title}`,
            `最初の停留所：${this.activeBus.stops[0].label}`,
            'mission',
            3600,
          );
          out.stateChanged = true;
          out.event = 'bus_boarded';
        } else {
          this.pointBeaconToNearestBus(vehicleControllers, actorX, actorZ);
          this.distanceToTargetMeters = Math.hypot(
            this.targetX - actorX,
            this.targetZ - actorZ,
          );
          return out;
        }
      }
    }

    // 制限時間カウントダウン
    this.remainingSec = Math.max(0, this.remainingSec - clampedDt);
    const dx = this.targetX - actorX;
    const dz = this.targetZ - actorZ;
    const distSq = dx * dx + dz * dz;
    this.distanceToTargetMeters = Math.sqrt(distSq);

    if (this.remainingSec <= 0) {
      const title = this.getActiveMissionTitle();
      this.clearActiveMissionState();
      this.showToast(
        `⏱️ 時間切れ：${title}`,
        'ミッションメニューからいつでも再挑戦できます',
        'warn',
        3800,
      );
      out.stateChanged = true;
      out.event = 'mission_timeout';
      return out;
    }

    // 1. デリバリー配達ミッション判定
    if (this.activeKind === 'delivery' && this.activeDelivery) {
      if (distSq <= DELIVERY_ARRIVAL_RADIUS_SQ) {
        const def = this.activeDelivery;
        const reachedStop = def.waypoints[this.currentStepIndex];
        const cpReward = def.checkpointRewardYen;
        const isLast = this.currentStepIndex >= def.waypoints.length - 1;

        if (!isLast) {
          wallet.addBonus(cpReward);
          this.progression.walletBalance = wallet.getBalance();
          this.progression.totalEarnedYen += cpReward;
          this.currentStepIndex += 1;
          this.applyCurrentBeaconTarget();
          const nextStop = def.waypoints[this.currentStepIndex];
          this.showToast(
            `📦 配達完了（${this.currentStepIndex}/${def.waypoints.length}）：${reachedStop.label} +${formatYen(cpReward)}`,
            `次へ：${nextStop.label}`,
            'reward',
            3200,
          );
          out.stateChanged = true;
          out.event = 'delivery_checkpoint';
          out.rewardYen = cpReward;
          return out;
        }

        // 全箇所配達完了！
        const prevRank = computeCityRank(
          this.getTotalClears(),
          this.progression.totalEarnedYen,
        ).current.level;
        const timeBonus = Math.min(
          def.maxTimeBonusYen,
          Math.floor(this.remainingSec) * def.timeBonusPerSecYen,
        );
        const totalFinishReward = cpReward + def.clearBonusYen + timeBonus;
        wallet.addBonus(totalFinishReward);
        this.progression.walletBalance = wallet.getBalance();
        this.progression.totalEarnedYen += totalFinishReward;
        this.progression.deliveryClears += 1;

        const nextRank = computeCityRank(
          this.getTotalClears(),
          this.progression.totalEarnedYen,
        ).current;
        const rankedUp = nextRank.level > prevRank;

        this.clearActiveMissionState();
        if (rankedUp) {
          this.showToast(
            `🏆 ランクアップ！ ${nextRank.badge} ${nextRank.title}`,
            `配達完了！ 合計 +${formatYen(totalFinishReward)} 獲得`,
            'reward',
            4800,
          );
        } else {
          this.showToast(
            `🎉 配達ミッション完了！ +${formatYen(totalFinishReward)}`,
            `完走ボーナス ${formatYen(def.clearBonusYen)} ＋ 残り時間ボーナス ${formatYen(timeBonus)}`,
            'reward',
            4600,
          );
        }
        out.stateChanged = true;
        out.event = 'delivery_complete';
        out.rewardYen = totalFinishReward;
        out.rankedUp = rankedUp;
        return out;
      }
      return out;
    }

    // 2. 路線バス／観光バス運行ミッション判定
    if (this.activeKind === 'bus' && this.activeBus) {
      const def = this.activeBus;
      const drivingBusNow = isDriving && isBusVehicle(activeVehicle);
      const inZone = drivingBusNow && distSq <= BUS_STOP_RADIUS_SQ;
      if (inZone !== this.inBusStopZone) {
        this.inBusStopZone = inZone;
        out.stateChanged = true;
      }

      if (inZone && activeVehicle) {
        const speedAbs = Math.abs(activeVehicle.getSpeed());
        if (speedAbs <= BUS_MAX_BOARDING_SPEED_MS) {
          this.busStopHoldSec += clampedDt;
          out.stateChanged = true;
          if (this.busStopHoldSec >= def.stopHoldSec) {
            const reached = def.stops[this.currentStepIndex];
            const isLast = this.currentStepIndex >= def.stops.length - 1;
            this.busStopHoldSec = 0;
            this.inBusStopZone = false;

            if (!isLast) {
              wallet.addBonus(def.stopRewardYen);
              this.progression.walletBalance = wallet.getBalance();
              this.progression.totalEarnedYen += def.stopRewardYen;
              this.currentStepIndex += 1;
              this.applyCurrentBeaconTarget();
              const nextStop = def.stops[this.currentStepIndex];
              this.showToast(
                `🚌 乗降完了（${this.currentStepIndex}/${def.stops.length}）：${reached.label} +${formatYen(def.stopRewardYen)}`,
                `次の停留所：${nextStop.label}`,
                'reward',
                3400,
              );
              out.stateChanged = true;
              out.event = 'bus_stop_complete';
              out.rewardYen = def.stopRewardYen;
              return out;
            }

            // 全バス停完了！
            const prevRank = computeCityRank(
              this.getTotalClears(),
              this.progression.totalEarnedYen,
            ).current.level;
            const safeBonus =
              activeVehicle.getHp() >= 85 ? def.safeDriveBonusYen : 0;
            const timeBonus = Math.min(
              def.maxTimeBonusYen,
              Math.floor(this.remainingSec) * def.timeBonusPerSecYen,
            );
            const totalFinishReward =
              def.stopRewardYen + def.clearBonusYen + safeBonus + timeBonus;
            wallet.addBonus(totalFinishReward);
            this.progression.walletBalance = wallet.getBalance();
            this.progression.totalEarnedYen += totalFinishReward;
            this.progression.busClears += 1;

            const nextRank = computeCityRank(
              this.getTotalClears(),
              this.progression.totalEarnedYen,
            ).current;
            const rankedUp = nextRank.level > prevRank;

            this.clearActiveMissionState();
            if (rankedUp) {
              this.showToast(
                `🏆 ランクアップ！ ${nextRank.badge} ${nextRank.title}`,
                `バス運行完了！ 合計 +${formatYen(totalFinishReward)} 獲得`,
                'reward',
                4800,
              );
            } else {
              this.showToast(
                `🎉 バス安全運行完了！ +${formatYen(totalFinishReward)}`,
                `完走 ${formatYen(def.clearBonusYen)}${safeBonus > 0 ? ` ＋ 無事故 ${formatYen(safeBonus)}` : ''} ＋ 定時 ${formatYen(timeBonus)}`,
                'reward',
                4800,
              );
            }
            out.stateChanged = true;
            out.event = 'bus_complete';
            out.rewardYen = totalFinishReward;
            out.rankedUp = rankedUp;
            return out;
          }
        } else if (this.busStopHoldSec > 0) {
          this.busStopHoldSec = Math.max(0, this.busStopHoldSec - clampedDt * 1.4);
          out.stateChanged = true;
        }
      } else if (this.busStopHoldSec > 0) {
        this.busStopHoldSec = Math.max(0, this.busStopHoldSec - clampedDt * 2.0);
        out.stateChanged = true;
      }
    }

    return out;
  }

  /** カスタムペイントの購入または切替を行う */
  public selectOrPurchasePaint(
    paintId: CustomPaintId,
    wallet: WalletSystem,
  ): { ok: boolean; purchased: boolean; message: string; subText: string | null } {
    const item = CUSTOM_PAINT_CATALOG.find((c) => c.id === paintId);
    if (!item) {
      return { ok: false, purchased: false, message: 'カラーが見つかりません', subText: null };
    }

    const unlocked =
      item.unlockItemId === null || this.unlockedSet.has(item.unlockItemId);
    let purchased = false;

    if (!unlocked && item.unlockItemId) {
      if (!wallet.spend(item.priceYen)) {
        const need = item.priceYen - wallet.getBalance();
        this.showToast(
          `💴 所持金が足りません（あと ${formatYen(need)}）`,
          '配達やバス運行・タイムアタックで報酬を稼ごう！',
          'warn',
          3200,
        );
        return {
          ok: false,
          purchased: false,
          message: '所持金が足りません',
          subText: null,
        };
      }
      this.unlockedSet.add(item.unlockItemId);
      this.progression.unlockedItemIds = Array.from(this.unlockedSet);
      this.progression.walletBalance = wallet.getBalance();
      purchased = true;
    }

    this.progression.selectedPaintId = paintId;
    const msg = purchased
      ? `🎨 「${item.name}」をアンロック＆適用しました！`
      : `🎨 愛車カラーを「${item.name}」に変更しました`;
    const sub =
      'ガレージ展示車両および対応する乗用車・スポーツカー・スーパーカー・クラシックカーへ反映されます';
    this.showToast(msg, sub, 'unlock', 3400);
    return { ok: true, purchased, message: msg, subText: sub };
  }

  /** スペシャルホーンの購入または切替を行う */
  public selectOrPurchaseHorn(
    hornId: CustomHornId,
    wallet: WalletSystem,
  ): { ok: boolean; purchased: boolean } {
    const item = CUSTOM_HORN_CATALOG.find((c) => c.id === hornId);
    if (!item) return { ok: false, purchased: false };

    const unlocked =
      item.unlockItemId === null || this.unlockedSet.has(item.unlockItemId);
    let purchased = false;

    if (!unlocked && item.unlockItemId) {
      if (!wallet.spend(item.priceYen)) {
        const need = item.priceYen - wallet.getBalance();
        this.showToast(
          `💴 所持金が足りません（あと ${formatYen(need)}）`,
          '配達・バス運行・コイン収集で資金を貯めよう！',
          'warn',
          3200,
        );
        return { ok: false, purchased: false };
      }
      this.unlockedSet.add(item.unlockItemId);
      this.progression.unlockedItemIds = Array.from(this.unlockedSet);
      this.progression.walletBalance = wallet.getBalance();
      purchased = true;
    }

    this.progression.selectedHornId = hornId;
    this.showToast(
      purchased
        ? `📣 「${item.name}」をアンロック＆設定しました！`
        : `📣 クラクションを「${item.name}」に切り替えました`,
      '運転中のホーンボタン（または H キー）で鳴らせます',
      'unlock',
      3200,
    );
    return { ok: true, purchased };
  }

  /** マイカー呼び出し（デリバリー召喚）特典をアンロックする */
  public purchaseCarDeliveryPerk(wallet: WalletSystem): boolean {
    if (this.unlockedSet.has(CAR_DELIVERY_PERK_ITEM_ID)) return true;
    if (!wallet.spend(CAR_DELIVERY_PERK_PRICE_YEN)) {
      const need = CAR_DELIVERY_PERK_PRICE_YEN - wallet.getBalance();
      this.showToast(
        `💴 所持金が足りません（あと ${formatYen(need)}）`,
        'マイカー呼び出しは ¥2,500 でアンロックできます',
        'warn',
        3200,
      );
      return false;
    }
    this.unlockedSet.add(CAR_DELIVERY_PERK_ITEM_ID);
    this.progression.unlockedItemIds = Array.from(this.unlockedSet);
    this.progression.walletBalance = wallet.getBalance();
    this.showToast(
      '📲 「マイカー呼び出し」をアンロックしました！',
      '街のどこからでもマイガレージの愛車を最寄り道路へ呼び出せます',
      'unlock',
      4200,
    );
    return true;
  }

  /** セーブ初期化時にすべてのミッション進行・戦績・アンロック・選択中カスタムを初期化する */
  public resetProgression(initialWalletBalance = 1000): void {
    this.clearActiveMissionState();
    this.modalOpen = false;
    this.progression = createDefaultProgression(initialWalletBalance);
    this.rebuildUnlockedSet();
    this.toastMessage = null;
    this.toastSubText = null;
  }

  /** ミニマップ用目標ピンをゼロアロケーションで書き込む */
  public fillMinimapTarget(out: MissionMinimapTarget): void {
    if (this.activeKind === 'none') {
      out.active = false;
      return;
    }
    out.active = true;
    out.x = this.targetX;
    out.z = this.targetZ;
    out.kind =
      this.activeKind === 'delivery'
        ? 'delivery'
        : this.awaitingBusBoard
          ? 'bus_pickup'
          : 'bus_stop';
  }

  public getStatus(): MissionLoopStatusSnapshot {
    const totalClears = this.getTotalClears();
    const rankInfo = computeCityRank(totalClears, this.progression.totalEarnedYen);

    const totalSteps =
      this.activeKind === 'delivery' && this.activeDelivery
        ? this.activeDelivery.waypoints.length
        : this.activeKind === 'bus' && this.activeBus
          ? this.activeBus.stops.length
          : 0;
    const stopHoldTarget = this.activeBus?.stopHoldSec ?? 1.5;

    const unlockedPaintsCount = CUSTOM_PAINT_CATALOG.filter(
      (c) => c.unlockItemId !== null && this.unlockedSet.has(c.unlockItemId),
    ).length;

    const achievements: AchievementBadgeView[] = [
      {
        id: 'ach_first_delivery',
        icon: '📦',
        title: '街の配達デビュー',
        desc: 'デリバリー配達を1回以上完了',
        unlocked: this.progression.deliveryClears >= 1,
      },
      {
        id: 'ach_first_bus',
        icon: '🚌',
        title: '安全運行ドライバー',
        desc: '路線／観光バス運行を1回以上完了',
        unlocked: this.progression.busClears >= 1,
      },
      {
        id: 'ach_first_ta',
        icon: '🏁',
        title: 'タイムアタック制覇',
        desc: 'タイムアタックを1回以上完走',
        unlocked: this.progression.timeAttackClears >= 1,
      },
      {
        id: 'ach_paint_owner',
        icon: '🎨',
        title: 'カスタムオーナー',
        desc: '愛車カスタムペイントを1色以上解放',
        unlocked: unlockedPaintsCount >= 1,
      },
      {
        id: 'ach_car_delivery',
        icon: '📲',
        title: 'どこでも愛車ライフ',
        desc: 'マイカー呼び出し特典をアンロック',
        unlocked: this.hasCarDeliveryPerk(),
      },
      {
        id: 'ach_city_master',
        icon: '👑',
        title: 'シティマスター',
        desc: '最高シティランク Lv.5 に到達',
        unlocked: rankInfo.current.level >= 5,
      },
    ];

    return {
      modalOpen: this.modalOpen,
      activeMissionKind: this.activeKind,
      activeMissionId:
        this.activeDelivery?.id ?? this.activeBus?.id ?? null,
      activeMissionTitle: this.getActiveMissionTitle(),
      nextDestinationLabel: this.targetLabel,
      currentStepIndex: this.currentStepIndex,
      totalSteps,
      remainingSec: this.remainingSec,
      awaitingBusBoard: this.awaitingBusBoard,
      busStopProgress01:
        this.activeKind === 'bus' && !this.awaitingBusBoard
          ? Math.max(0, Math.min(1, this.busStopHoldSec / stopHoldTarget))
          : 0,
      inBusStopZone: this.inBusStopZone,
      distanceToTargetMeters: this.distanceToTargetMeters,
      deliveryClears: this.progression.deliveryClears,
      busClears: this.progression.busClears,
      timeAttackClears: this.progression.timeAttackClears,
      totalClears,
      totalEarnedYen: this.progression.totalEarnedYen,
      bestTimeAttackMs: this.progression.bestTimeAttackMs,
      cityRankLevel: rankInfo.current.level,
      cityRankTitle: rankInfo.current.title,
      cityRankBadge: rankInfo.current.badge,
      nextRankTitle: rankInfo.next?.title ?? null,
      nextRankProgress01: rankInfo.progress01,
      unlockedItemIds: Array.from(this.unlockedSet),
      selectedPaintId: this.progression.selectedPaintId,
      selectedHornId: this.progression.selectedHornId,
      hasCarDeliveryPerk: this.hasCarDeliveryPerk(),
      achievements,
      toastMessage: this.toastMessage,
      toastSubText: this.toastSubText,
      toastTone: this.toastTone,
    };
  }

  public dispose(): void {
    this.scene.remove(this.beaconRoot);
    this.ringGeo.dispose();
    this.pillarGeo.dispose();
    this.ringMat.dispose();
    this.pillarMat.dispose();
  }

  private getTotalClears(): number {
    return (
      this.progression.deliveryClears +
      this.progression.busClears +
      this.progression.timeAttackClears
    );
  }

  private getActiveMissionTitle(): string {
    if (this.activeKind === 'delivery' && this.activeDelivery) {
      return this.activeDelivery.title;
    }
    if (this.activeKind === 'bus' && this.activeBus) {
      return this.activeBus.title;
    }
    return '';
  }

  private rebuildUnlockedSet(): void {
    this.unlockedSet.clear();
    for (let i = 0; i < this.progression.unlockedItemIds.length; i += 1) {
      this.unlockedSet.add(this.progression.unlockedItemIds[i]);
    }
  }

  private clearActiveMissionState(): void {
    this.activeKind = 'none';
    this.activeDelivery = null;
    this.activeBus = null;
    this.currentStepIndex = 0;
    this.remainingSec = 0;
    this.awaitingBusBoard = false;
    this.busStopHoldSec = 0;
    this.inBusStopZone = false;
    this.targetLabel = '';
    this.distanceToTargetMeters = 0;
    this.beaconRoot.visible = false;
  }

  private applyCurrentBeaconTarget(): void {
    let wp: MissionWaypointDef | null = null;
    if (this.activeKind === 'delivery' && this.activeDelivery) {
      wp = this.activeDelivery.waypoints[this.currentStepIndex] ?? null;
      this.ringMat.color.setHex(BEACON_COLOR_DELIVERY_RING);
      this.pillarMat.color.setHex(BEACON_COLOR_DELIVERY_PILLAR);
    } else if (this.activeKind === 'bus' && this.activeBus) {
      wp = this.activeBus.stops[this.currentStepIndex] ?? null;
      this.ringMat.color.setHex(BEACON_COLOR_BUS_RING);
      this.pillarMat.color.setHex(BEACON_COLOR_BUS_PILLAR);
    }
    if (!wp) {
      this.beaconRoot.visible = false;
      return;
    }
    this.targetX = wp.x;
    this.targetZ = wp.z;
    this.targetLabel = wp.label;
    const gy = Math.max(0, this.collisionWorld.getGroundHeight(wp.x, wp.z));
    this.beaconRoot.position.set(wp.x, gy + 0.08, wp.z);
    this.beaconRoot.visible = true;
  }

  private pointBeaconToNearestBus(
    vehicleControllers: readonly VehicleController[],
    actorX: number,
    actorZ: number,
  ): void {
    let bestX = 17.4;
    let bestZ = 104.0;
    let bestName = '路線バス（駅前ロータリー）';
    let bestDistSq = Infinity;

    for (let i = 0; i < vehicleControllers.length; i += 1) {
      const vc = vehicleControllers[i];
      if (!isBusVehicle(vc) || !vc.isDrivable()) continue;
      vc.getPosition(this.tempBusPos);
      const dx = this.tempBusPos.x - actorX;
      const dz = this.tempBusPos.z - actorZ;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestX = this.tempBusPos.x;
        bestZ = this.tempBusPos.z;
        bestName = `${vc.getDisplayName()}に乗車しよう`;
      }
    }

    this.targetX = bestX;
    this.targetZ = bestZ;
    this.targetLabel = bestName;
    const gy = Math.max(0, this.collisionWorld.getGroundHeight(bestX, bestZ));
    this.beaconRoot.position.set(bestX, gy + 0.08, bestZ);
    this.ringMat.color.setHex(BEACON_COLOR_BUS_PICKUP_RING);
    this.pillarMat.color.setHex(BEACON_COLOR_BUS_PICKUP_PILLAR);
    this.beaconRoot.visible = true;
  }
}
