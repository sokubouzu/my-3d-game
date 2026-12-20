import { EXPANDED_BENCH_PLACEMENTS, type BenchPlacement } from '../world/expandedWorld';
import {
  findTakeshibaSeatById,
  getTakeshibaSeats,
  type TakeshibaSeatSpec,
} from '../world/takeshibaBaysideConfig';
import {
  findIslandSeatById,
  getIslandSeats,
  type IslandSeatSpec,
} from '../world/islandAreaConfig';
import type { PettableDogInfo } from '../world/dogSystem';

export type StreetLifePromptKind =
  | 'none'
  | 'dog'
  | 'vending'
  | 'bench'
  | 'bench_stand';

export type StreetLifeToastTone = 'dog' | 'drink' | 'bench' | 'spot' | 'warn';

export interface VendingInteractPoint {
  id: string;
  label: string;
  x: number;
  z: number;
}

export interface ScenicSpotDef {
  id: string;
  name: string;
  subtitle: string;
  x: number;
  z: number;
  radius: number;
}

export interface MinimapScenicSpotPoint {
  x: number;
  z: number;
  discovered: boolean;
}

export interface ActiveBenchSeat {
  id: string;
  label: string;
  benchX: number;
  benchZ: number;
  /** プレイヤー座り時のモデル原点 X/Z（Mixamo Sitting の -0.34m 後方オフセットを補正） */
  seatRootX: number;
  seatRootZ: number;
  /** 立ち上がり時の安全な前方歩道位置 */
  standX: number;
  standZ: number;
  facingYaw: number;
  /** ビーチチェア等、地面からの座面高さ補正 (m) */
  seatOffsetY?: number;
  /** ビーチチェア等のリクライニング後傾角 (rad) */
  reclinePitchRad?: number;
}

export interface StreetLifeStatusSnapshot {
  promptKind: StreetLifePromptKind;
  promptLabel: string;
  promptSubLabel: string;
  promptTargetId: string | null;
  isSittingOnBench: boolean;
  activeBenchLabel: string | null;
  drinkBuffRemainingSec: number;
  drinkBuffDurationSec: number;
  discoveredSpotCount: number;
  totalSpotCount: number;
  toastMessage: string | null;
  toastSubText: string | null;
  toastTone: StreetLifeToastTone;
}

export const VENDING_DRINK_PRICE_YEN = 120;
export const DRINK_BUFF_DURATION_SEC = 30.0;
export const DRINK_BUFF_SPEED_MULTIPLIER = 1.28;
export const SCENIC_DISCOVERY_REWARD_YEN = 300;

const STORAGE_KEY_SCENIC_SPOTS = 'my3dgame.scenicSpots.v1';

const DRINK_FLAVORS: readonly string[] = [
  '冷たいサイダー',
  '香ばし緑茶',
  '微糖缶コーヒー',
  'ビタミン炭酸',
  '冷やしオレンジ',
];

/**
 * 街中の全13基のリアル GLB 自販機座標（cityLayout.ts 3基 + japaneseProps.ts 10基 と完全一致）。
 */
export const VENDING_INTERACT_POINTS: readonly VendingInteractPoint[] = [
  // 内側コア街区（cityLayout.ts ペアGLB 3基）
  { id: 'prop_vending_nw', label: '北西通り自販機', x: -10.3, z: -14.0 },
  { id: 'prop_vending_se', label: '南東通り自販機', x: 10.3, z: 14.0 },
  { id: 'prop_vending_sw', label: '南西通り自販機', x: -10.3, z: 24.0 },
  // 拡張街区・公園・駅前広場（japaneseProps.ts 共有GLB 10基）
  { id: 'jp_vm_n_west', label: '北通り西自販機', x: -10.35, z: -38.0 },
  { id: 'jp_vm_n_east', label: '北通り東自販機', x: 10.35, z: -48.0 },
  { id: 'jp_vm_s_west', label: '南通り西自販機', x: -10.35, z: 44.0 },
  { id: 'jp_vm_s_east', label: '南通り東自販機', x: 10.35, z: 52.0 },
  { id: 'jp_vm_w_north', label: '西通り自販機', x: -36.0, z: -10.35 },
  { id: 'jp_vm_e_south', label: '東通り自販機', x: 38.0, z: 10.35 },
  { id: 'jp_vm_park_w', label: '公園西口自販機', x: 13.4, z: -95.5 },
  { id: 'jp_vm_park_n', label: '公園北口自販機', x: 61.5, z: -120.6 },
  { id: 'jp_vm_plaza_w', label: '駅前西自販機', x: -29.8, z: 91.5 },
  { id: 'jp_vm_plaza_e', label: '駅前東自販機', x: 28.0, z: 104.0 },
];

/**
 * PHASE 5-F2: 徒歩で訪れると初回発見ボーナス（+¥300）が出るフォトジェニック景観スポット8箇所。
 */
export const SCENIC_SPOTS: readonly ScenicSpotDef[] = [
  {
    id: 'spot_sakura_fountain',
    name: 'さくら中央公園の噴水',
    subtitle: '水しぶきと光の多段石造噴水',
    x: 55.0,
    z: -102.0,
    radius: 11.5,
  },
  {
    id: 'spot_station_rotary',
    name: '中央駅南口ロータリー＆時計塔',
    subtitle: '4面時計塔がそびえる駅前広場',
    x: 0.0,
    z: 104.0,
    radius: 23.0,
  },
  {
    id: 'spot_gas_station',
    name: '外周西のクラシック給油所',
    subtitle: '赤いキャノピーのロードサイド・スポット',
    x: -101.0,
    z: -76.0,
    radius: 14.5,
  },
  {
    id: 'spot_inakaya_alley',
    name: '居酒屋『田舎屋』と下町角',
    subtitle: '提灯と暖簾が迎える街角',
    x: -20.0,
    z: -16.0,
    radius: 9.5,
  },
  {
    id: 'spot_buster_brown',
    name: 'ヴィンテージ靴店『BUSTER BROWN』',
    subtitle: 'レトロな商業店舗通り',
    x: -44.0,
    z: 38.0,
    radius: 13.0,
  },
  {
    id: 'spot_park_playground',
    name: 'さくら公園の遊具広場＆東屋',
    subtitle: '木漏れ日とブランコ・東屋の憩い空間',
    x: 34.5,
    z: -108.9,
    radius: 11.0,
  },
  {
    id: 'spot_west_new_town',
    name: '西側・新都心ビジネス大通り',
    subtitle: 'ビル群が連なる都会の目抜き通り',
    x: -198.0,
    z: 0.0,
    radius: 19.0,
  },
  {
    id: 'spot_east_japan_street',
    name: '東側・提灯灯る日本商店街',
    subtitle: '昭和情緒あふれる東側アーケード通り',
    x: 192.3,
    z: -4.3,
    radius: 17.0,
  },
];

function loadDiscoveredSpots(): Set<string> {
  const out = new Set<string>();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY_SCENIC_SPOTS);
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (typeof item === 'string') {
            out.add(item);
          }
        }
      }
    }
  } catch {
    // ストレージ不可時は空セットで動作
  }
  return out;
}

function saveDiscoveredSpots(spots: Set<string>): void {
  try {
    window.localStorage.setItem(
      STORAGE_KEY_SCENIC_SPOTS,
      JSON.stringify(Array.from(spots)),
    );
  } catch {
    // 無視
  }
}

function getBenchLabel(bench: BenchPlacement): string {
  if (bench.id.startsWith('bench_park_c')) return '噴水広場ベンチ';
  if (bench.id.startsWith('bench_park_')) return 'さくら公園ベンチ';
  return '駅前広場ベンチ';
}

function toActiveBenchSeat(bench: BenchPlacement): ActiveBenchSeat {
  const fwdX = Math.sin(bench.yaw);
  const fwdZ = Math.cos(bench.yaw);
  return {
    id: bench.id,
    label: getBenchLabel(bench),
    benchX: bench.x,
    benchZ: bench.z,
    // player.glb Sitting クリップは Hips がローカル -0.34m 後退するため +0.40m 前方オフセットで座面中央へ着座
    seatRootX: bench.x + fwdX * 0.4,
    seatRootZ: bench.z + fwdZ * 0.4,
    standX: bench.x + fwdX * 0.96,
    standZ: bench.z + fwdZ * 0.96,
    facingYaw: bench.yaw,
  };
}

function takeshibaSeatToActiveBenchSeat(seat: TakeshibaSeatSpec): ActiveBenchSeat {
  return {
    id: seat.id,
    label: seat.label,
    benchX: seat.x,
    benchZ: seat.z,
    seatRootX: seat.seatRootX,
    seatRootZ: seat.seatRootZ,
    standX: seat.standX,
    standZ: seat.standZ,
    facingYaw: seat.facingYaw,
  };
}

function islandSeatToActiveBenchSeat(seat: IslandSeatSpec): ActiveBenchSeat {
  return {
    id: seat.id,
    label: seat.label,
    benchX: seat.x,
    benchZ: seat.z,
    seatRootX: seat.seatRootX,
    seatRootZ: seat.seatRootZ,
    standX: seat.standX,
    standZ: seat.standZ,
    facingYaw: seat.facingYaw,
    seatOffsetY: seat.seatOffsetY,
    reclinePitchRad: seat.reclinePitchRad,
  };
}

/**
 * PHASE 5-F2 / PHASE 6-BAYSIDE-LIFE1: 街歩き＆竹芝ベイサイド寄り道要素の統合コントローラー。
 * - 自販機ドリンク購入（¥120 → 30秒間ダッシュ速度UP＆スタミナ快調バフ）
 * - 公園・駅前広場ベンチおよび竹芝エリアの全ベンチ・テラス席イス着座・眺めモード
 * - 街中＆拡張エリアのフォトジェニック景観スポット8箇所の発見（初回 +¥300・localStorage 保存）
 * - 犬のふれあいプロンプトと統合したコンテキストUI管理
 */
export class StreetLifeSystem {
  private readonly discoveredSpots: Set<string>;
  private activeBench: ActiveBenchSeat | null = null;
  private benchElapsedSec = 0;

  private drinkBuffRemainingSec = 0;
  private drinkFlavorCursor = 0;

  private promptKind: StreetLifePromptKind = 'none';
  private promptLabel = '';
  private promptSubLabel = '';
  private promptTargetId: string | null = null;
  private promptDistanceMeters = Infinity;

  private toastMessage: string | null = null;
  private toastSubText: string | null = null;
  private toastTone: StreetLifeToastTone = 'spot';
  private toastUntilMs = 0;

  constructor() {
    this.discoveredSpots = loadDiscoveredSpots();
  }

  public isSittingOnBench(): boolean {
    return this.activeBench !== null;
  }

  public getActiveBench(): ActiveBenchSeat | null {
    return this.activeBench;
  }

  public getBenchElapsedSec(): number {
    return this.benchElapsedSec;
  }

  public getDrinkBuffRemainingSec(): number {
    return this.drinkBuffRemainingSec;
  }

  public getPlayerSpeedMultiplier(): number {
    return this.drinkBuffRemainingSec > 0 ? DRINK_BUFF_SPEED_MULTIPLIER : 1.0;
  }

  public getPromptKind(): StreetLifePromptKind {
    return this.promptKind;
  }

  public getPromptTargetId(): string | null {
    return this.promptTargetId;
  }

  public getPromptDistanceMeters(): number {
    return this.promptDistanceMeters;
  }

  public getDiscoveredSpotCount(): number {
    return this.discoveredSpots.size;
  }

  public showToast(
    message: string,
    subText: string | null,
    tone: StreetLifeToastTone,
    durationMs = 3600,
  ): void {
    this.toastMessage = message;
    this.toastSubText = subText;
    this.toastTone = tone;
    this.toastUntilMs = performance.now() + durationMs;
  }

  /** 自販機ドリンク購入成立時のバフ付与＆ドリンク名返却 */
  public activateDrinkBuff(): string {
    const flavor = DRINK_FLAVORS[this.drinkFlavorCursor % DRINK_FLAVORS.length];
    this.drinkFlavorCursor += 1;
    this.drinkBuffRemainingSec = DRINK_BUFF_DURATION_SEC;
    this.showToast(
      `🥤 ${flavor}を購入！（-¥${VENDING_DRINK_PRICE_YEN}）`,
      '30秒間 徒歩ダッシュ速度UP＆スタミナ快調！',
      'drink',
      3800,
    );
    return flavor;
  }

  public enterBench(benchId: string): ActiveBenchSeat | null {
    const found = EXPANDED_BENCH_PLACEMENTS.find((b) => b.id === benchId);
    let seat: ActiveBenchSeat | null = null;
    if (found) {
      seat = toActiveBenchSeat(found);
    } else {
      const tkSeat = findTakeshibaSeatById(benchId);
      if (tkSeat && tkSeat.occupiedByNpcId === null) {
        seat = takeshibaSeatToActiveBenchSeat(tkSeat);
      } else {
        const islSeat = findIslandSeatById(benchId);
        if (islSeat) {
          seat = islandSeatToActiveBenchSeat(islSeat);
        }
      }
    }
    if (!seat) return null;
    this.activeBench = seat;
    this.benchElapsedSec = 0;
    this.showToast(
      `🪑 ${seat.label}で ひとやすみ`,
      'ながめモード中 — タップ または いどうで たちあがる',
      'bench',
      3200,
    );
    return seat;
  }

  public exitBench(): ActiveBenchSeat | null {
    const prev = this.activeBench;
    this.activeBench = null;
    this.benchElapsedSec = 0;
    return prev;
  }

  public clearPrompt(): void {
    this.promptKind = 'none';
    this.promptLabel = '';
    this.promptSubLabel = '';
    this.promptTargetId = null;
    this.promptDistanceMeters = Infinity;
  }

  /**
   * PHASE 6-BAYSIDE-LIFE1: 竹芝エリア滞在時の毎フレーム更新。
   * - 元の街の自販機・景観スポット座標との誤発火を防ぎつつ、竹芝内の空席ベンチ＆テラス席イス（全38空席）のみ近接判定。
   */
  public updateTakeshiba(
    dt: number,
    isOnFoot: boolean,
    playerX: number,
    playerZ: number,
  ): { stateChanged: boolean } {
    let stateChanged = false;

    const prevBuffActive = this.drinkBuffRemainingSec > 0;
    if (this.drinkBuffRemainingSec > 0) {
      this.drinkBuffRemainingSec = Math.max(0, this.drinkBuffRemainingSec - dt);
      if (prevBuffActive && this.drinkBuffRemainingSec === 0) {
        stateChanged = true;
      }
    }

    if (this.activeBench) {
      this.benchElapsedSec += dt;
    }

    const nowMs = performance.now();
    if (this.toastMessage !== null && nowMs > this.toastUntilMs) {
      this.toastMessage = null;
      this.toastSubText = null;
      stateChanged = true;
    }

    let nextKind: StreetLifePromptKind = 'none';
    let nextLabel = '';
    let nextSubLabel = '';
    let nextTargetId: string | null = null;
    let bestDist = Infinity;

    if (this.activeBench) {
      nextKind = 'bench_stand';
      nextLabel = '🚶 たつ';
      nextSubLabel = `${this.activeBench.label} (E/F)`;
      nextTargetId = this.activeBench.id;
      bestDist = 0;
    } else if (isOnFoot) {
      const seats = getTakeshibaSeats();
      for (let i = 0; i < seats.length; i += 1) {
        const seat = seats[i];
        if (seat.occupiedByNpcId !== null) continue;
        const maxRange = seat.kind === 'terrace_chair' ? 2.15 : 2.35;
        const dist = Math.hypot(playerX - seat.x, playerZ - seat.z);
        if (dist <= maxRange && dist < bestDist) {
          bestDist = dist;
          nextKind = 'bench';
          nextLabel = '🪑 すわる';
          nextSubLabel = `${seat.label} (E/F)`;
          nextTargetId = seat.id;
        }
      }
    }

    this.promptDistanceMeters = bestDist;

    if (
      this.promptKind !== nextKind ||
      this.promptLabel !== nextLabel ||
      this.promptSubLabel !== nextSubLabel ||
      this.promptTargetId !== nextTargetId
    ) {
      this.promptKind = nextKind;
      this.promptLabel = nextLabel;
      this.promptSubLabel = nextSubLabel;
      this.promptTargetId = nextTargetId;
      stateChanged = true;
    }

    return { stateChanged };
  }

  /**
   * PHASE 6-ISLAND1b: しおかぜじま滞在時の毎フレーム更新。
   * - ビーチチェア 8 脚・木製ベンチ 3 基（全 11 席）のみを近接判定し、街・竹芝の要素とは完全分離。
   */
  public updateIsland(
    dt: number,
    isOnFoot: boolean,
    playerX: number,
    playerZ: number,
  ): { stateChanged: boolean } {
    let stateChanged = false;

    const prevBuffActive = this.drinkBuffRemainingSec > 0;
    if (this.drinkBuffRemainingSec > 0) {
      this.drinkBuffRemainingSec = Math.max(0, this.drinkBuffRemainingSec - dt);
      if (prevBuffActive && this.drinkBuffRemainingSec === 0) {
        stateChanged = true;
      }
    }

    if (this.activeBench) {
      this.benchElapsedSec += dt;
    }

    const nowMs = performance.now();
    if (this.toastMessage !== null && nowMs > this.toastUntilMs) {
      this.toastMessage = null;
      this.toastSubText = null;
      stateChanged = true;
    }

    let nextKind: StreetLifePromptKind = 'none';
    let nextLabel = '';
    let nextSubLabel = '';
    let nextTargetId: string | null = null;
    let bestDist = Infinity;

    if (this.activeBench) {
      nextKind = 'bench_stand';
      nextLabel = '🚶 たつ';
      nextSubLabel = `${this.activeBench.label} (E/F)`;
      nextTargetId = this.activeBench.id;
      bestDist = 0;
    } else if (isOnFoot) {
      const seats = getIslandSeats();
      for (let i = 0; i < seats.length; i += 1) {
        const seat = seats[i];
        const maxRange = seat.kind === 'beach_chair' ? 2.25 : 2.35;
        const dist = Math.hypot(playerX - seat.x, playerZ - seat.z);
        if (dist <= maxRange && dist < bestDist) {
          bestDist = dist;
          nextKind = 'bench';
          nextLabel = '🪑 すわる';
          nextSubLabel = `${seat.label} (E/F)`;
          nextTargetId = seat.id;
        }
      }
    }

    this.promptDistanceMeters = bestDist;

    if (
      this.promptKind !== nextKind ||
      this.promptLabel !== nextLabel ||
      this.promptSubLabel !== nextSubLabel ||
      this.promptTargetId !== nextTargetId
    ) {
      this.promptKind = nextKind;
      this.promptLabel = nextLabel;
      this.promptSubLabel = nextSubLabel;
      this.promptTargetId = nextTargetId;
      stateChanged = true;
    }

    return { stateChanged };
  }

  /**
   * 毎フレーム更新: バフタイマー進行・徒歩景観スポット初発見チェック・近接インタラクト候補更新。
   * 返り値: 今回フレームで初発見した景観スポット（なければ null）。
   */
  public update(
    dt: number,
    isOnFoot: boolean,
    playerX: number,
    playerZ: number,
    walletBalance: number,
    nearestDog: PettableDogInfo | null,
  ): {
    discoveredSpot: ScenicSpotDef | null;
    stateChanged: boolean;
  } {
    let stateChanged = false;

    const prevBuffActive = this.drinkBuffRemainingSec > 0;
    if (this.drinkBuffRemainingSec > 0) {
      this.drinkBuffRemainingSec = Math.max(0, this.drinkBuffRemainingSec - dt);
      if (prevBuffActive && this.drinkBuffRemainingSec === 0) {
        stateChanged = true;
      }
    }

    if (this.activeBench) {
      this.benchElapsedSec += dt;
    }

    const nowMs = performance.now();
    if (this.toastMessage !== null && nowMs > this.toastUntilMs) {
      this.toastMessage = null;
      this.toastSubText = null;
      stateChanged = true;
    }

    // 1. 徒歩でのフォトジェニック景観スポット初回発見判定
    let discoveredSpot: ScenicSpotDef | null = null;
    if (isOnFoot && !this.activeBench) {
      for (let i = 0; i < SCENIC_SPOTS.length; i += 1) {
        const spot = SCENIC_SPOTS[i];
        if (this.discoveredSpots.has(spot.id)) continue;
        const dx = playerX - spot.x;
        const dz = playerZ - spot.z;
        if (dx * dx + dz * dz <= spot.radius * spot.radius) {
          this.discoveredSpots.add(spot.id);
          saveDiscoveredSpots(this.discoveredSpots);
          discoveredSpot = spot;
          this.showToast(
            `📍 発見！ 「${spot.name}」（+¥${SCENIC_DISCOVERY_REWARD_YEN}）`,
            `${spot.subtitle}（${this.discoveredSpots.size}/${SCENIC_SPOTS.length}）`,
            'spot',
            4800,
          );
          stateChanged = true;
          break;
        }
      }
    }

    // 2. 近接コンテキストプロンプト判定（座り中 > 最も近い犬・自販機・ベンチ）
    let nextKind: StreetLifePromptKind = 'none';
    let nextLabel = '';
    let nextSubLabel = '';
    let nextTargetId: string | null = null;
    let bestDist = Infinity;

    if (this.activeBench) {
      nextKind = 'bench_stand';
      nextLabel = '🚶 立つ';
      nextSubLabel = `${this.activeBench.label} (E/F)`;
      nextTargetId = this.activeBench.id;
      bestDist = 0;
    } else if (isOnFoot) {
      // 2a. 犬（2.65m 以内）
      if (nearestDog && nearestDog.dist < bestDist) {
        bestDist = nearestDog.dist;
        nextKind = 'dog';
        nextLabel = '🐾 なでる';
        nextSubLabel = nearestDog.rewardReady
          ? `${nearestDog.name} (+¥100)`
          : `${nearestDog.name} (E/F)`;
        nextTargetId = nearestDog.id;
      }

      // 2b. 自販機（2.65m 以内）
      for (let i = 0; i < VENDING_INTERACT_POINTS.length; i += 1) {
        const vm = VENDING_INTERACT_POINTS[i];
        const dist = Math.hypot(playerX - vm.x, playerZ - vm.z);
        if (dist <= 2.65 && dist < bestDist) {
          bestDist = dist;
          nextKind = 'vending';
          nextLabel = `🥤 買う（¥${VENDING_DRINK_PRICE_YEN}）`;
          nextSubLabel =
            walletBalance >= VENDING_DRINK_PRICE_YEN
              ? 'ダッシュUP 30秒 (E/F)'
              : '残高不足 (¥120必要)';
          nextTargetId = vm.id;
        }
      }

      // 2c. ベンチ（2.35m 以内）
      for (let i = 0; i < EXPANDED_BENCH_PLACEMENTS.length; i += 1) {
        const bench = EXPANDED_BENCH_PLACEMENTS[i];
        const dist = Math.hypot(playerX - bench.x, playerZ - bench.z);
        if (dist <= 2.35 && dist < bestDist) {
          bestDist = dist;
          nextKind = 'bench';
          nextLabel = '🪑 座る';
          nextSubLabel = `${getBenchLabel(bench)} (E/F)`;
          nextTargetId = bench.id;
        }
      }
    }

    this.promptDistanceMeters = bestDist;

    if (
      this.promptKind !== nextKind ||
      this.promptLabel !== nextLabel ||
      this.promptSubLabel !== nextSubLabel ||
      this.promptTargetId !== nextTargetId
    ) {
      this.promptKind = nextKind;
      this.promptLabel = nextLabel;
      this.promptSubLabel = nextSubLabel;
      this.promptTargetId = nextTargetId;
      stateChanged = true;
    }

    return { discoveredSpot, stateChanged };
  }

  public fillMinimapScenicSpots(
    out: MinimapScenicSpotPoint[],
    maxCount: number,
  ): number {
    const count = Math.min(SCENIC_SPOTS.length, maxCount, out.length);
    for (let i = 0; i < count; i += 1) {
      const s = SCENIC_SPOTS[i];
      out[i].x = s.x;
      out[i].z = s.z;
      out[i].discovered = this.discoveredSpots.has(s.id);
    }
    return count;
  }

  public getStatus(): StreetLifeStatusSnapshot {
    return {
      promptKind: this.promptKind,
      promptLabel: this.promptLabel,
      promptSubLabel: this.promptSubLabel,
      promptTargetId: this.promptTargetId,
      isSittingOnBench: this.activeBench !== null,
      activeBenchLabel: this.activeBench?.label ?? null,
      drinkBuffRemainingSec: this.drinkBuffRemainingSec,
      drinkBuffDurationSec: DRINK_BUFF_DURATION_SEC,
      discoveredSpotCount: this.discoveredSpots.size,
      totalSpotCount: SCENIC_SPOTS.length,
      toastMessage: this.toastMessage,
      toastSubText: this.toastSubText,
      toastTone: this.toastTone,
    };
  }
}
