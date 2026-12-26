import type { VehicleType } from '../vehicle/vehicleConfig';
import type { TimeOfDayMode } from '../world/timeOfDay';
import type { WeatherMode } from '../world/weather';
import {
  createDefaultIslandTreasureSave,
  sanitizeIslandTreasureSave,
  type IslandTreasureSaveRecord,
} from '../gameplay/islandTreasureLogic';
import {
  createDefaultIslandWatercraftSave,
  sanitizeIslandWatercraftSave,
  type IslandWatercraftSaveRecord,
} from '../gameplay/islandWatercraftLogic';
import {
  createDefaultIslandFishingSave,
  sanitizeIslandFishingSave,
  type IslandFishingSaveRecord,
} from '../gameplay/islandFishingLogic';
import {
  createDefaultKuroshioMysterySave,
  sanitizeKuroshioMysterySave,
  type KuroshioFragmentId,
  type KuroshioMysterySaveRecord,
  type KuroshioStage,
} from '../gameplay/kuroshioMysteryLogic';
import {
  createDefaultBuddySave,
  sanitizeBuddySave,
  type BuddySaveRecord,
} from '../engine/buddyLogic';
import {
  createDefaultZeroFrontierSave,
  type ZeroFrontierSaveRecord,
} from '../vr/vrTypes';
import { sanitizeZeroFrontierSave } from '../vr/vrSafetyGuard';

export {
  createDefaultIslandTreasureSave,
  sanitizeIslandTreasureSave,
  type IslandTreasureSaveRecord,
  createDefaultIslandWatercraftSave,
  sanitizeIslandWatercraftSave,
  type IslandWatercraftSaveRecord,
  createDefaultIslandFishingSave,
  sanitizeIslandFishingSave,
  type IslandFishingSaveRecord,
  createDefaultKuroshioMysterySave,
  sanitizeKuroshioMysterySave,
  type KuroshioFragmentId,
  type KuroshioMysterySaveRecord,
  type KuroshioStage,
  createDefaultBuddySave,
  sanitizeBuddySave,
  type BuddySaveRecord,
  createDefaultZeroFrontierSave,
  sanitizeZeroFrontierSave,
  type ZeroFrontierSaveRecord,
};

export const GAME_SAVE_STORAGE_KEY = 'my3dgame.save.v1';
export const GAME_SAVE_VERSION = 1 as const;
export const MAX_GARAGE_SLOTS = 4;

export type HomeSpawnPreference = 'home_front' | 'home_bed' | 'city_center';

export type CustomPaintId =
  | 'default'
  | 'midnight_blue'
  | 'crimson_red'
  | 'pearl_white'
  | 'champagne_gold'
  | 'matte_black'
  | 'emerald_green';

export type CustomHornId = 'standard' | 'sports' | 'retro' | 'melody';

export type PlayerOutfitId =
  | 'default'
  | 'urban_navy'
  | 'street_crimson'
  | 'resort_white'
  | 'forest_outdoor'
  | 'midnight_mode';

export interface MissionProgressRecord {
  walletBalance: number;
  totalEarnedYen: number;
  deliveryClears: number;
  busClears: number;
  timeAttackClears: number;
  bestTimeAttackMs: number | null;
  unlockedItemIds: string[];
  selectedPaintId: CustomPaintId;
  selectedHornId: CustomHornId;
}

export interface GarageSlotRecord {
  vehicleId: string;
  displayName: string;
  vehicleType: VehicleType;
  accentColor?: string;
  savedAtIso: string;
}

/** PHASE 5-NPC3b: 重要NPCごとの信頼度・会話記憶レコード */
export interface NpcRelationRecord {
  trust: number;
  talkCount: number;
  storyStage: number;
  seenFlags: string[];
  lastTrustGainAt?: number;
}

/** PHASE 5-ATM1: 銀行口座の入出金履歴レコード */
export type BankTransactionType = 'deposit' | 'withdraw';

export interface BankTransactionRecord {
  timestamp: string;
  type: BankTransactionType;
  amount: number;
  balanceAfter: number;
}

/** PHASE 5-ATM1: 後方互換の銀行口座セーブレコード */
export interface BankSaveRecord {
  balance: number;
  history: BankTransactionRecord[];
}

/** PHASE 5-KONBINI2: 後方互換のコンビニ所持アイテムセーブレコード */
export interface KonbiniInventorySaveRecord {
  items: Record<string, number>;
}

/** PHASE 6-TRAIN1a / 6-BAYSIDE2 / 6-BAYSIDE-OCEAN1 / 6-ISLAND1a: 後方互換の電車きっぷ・竹芝/島訪問・遊覧船チケット＆発見記録セーブレコード */
export interface TrainTransitSaveRecord {
  toTakeshibaTickets: number;
  toCityTickets: number;
  hasVisitedTakeshiba?: boolean;
  cruiseTickets?: number;
  cruiseWildlifeTickets?: number;
  cruiseNightTickets?: number;
  cruiseIslandFerryTickets?: number;
  cruiseIslandReturnTickets?: number;
  hasVisitedIsland?: boolean;
  cruiseSelectedCourse?: 'wildlife' | 'night_fireworks' | 'island_ferry';
  cruiseDolphinDiscoveries?: number;
  cruiseWhaleDiscoveries?: number;
  cruiseNightPhotos?: number;
}

export interface GameSaveDataV1 {
  version: typeof GAME_SAVE_VERSION;
  updatedAtIso: string;
  timeOfDay: TimeOfDayMode;
  weather: WeatherMode;
  spawnAtHome: HomeSpawnPreference;
  garage: {
    slots: Array<GarageSlotRecord | null>;
    activeSlotIndex: number | null;
  };
  coinSummary?: {
    totalCollected: number;
  };
  /** PHASE 5-LOOP1: 後方互換のミッション戦績・所持金・アンロック・カスタム設定 */
  progression?: MissionProgressRecord;
  /** PHASE 5-NPC3b: 後方互換の重要NPC信頼度＆会話記憶 */
  npcRelations?: Record<string, NpcRelationRecord>;
  /** PHASE 5-ATM1: 後方互換の銀行口座残高＆直近取引履歴（最大15件） */
  bank?: BankSaveRecord;
  /** PHASE 5-KONBINI2: 後方互換のコンビニ所持アイテム数マップ */
  inventory?: KonbiniInventorySaveRecord;
  /** PHASE 5-KONBINI3b: 後方互換の「けいさんモード（お金の計算練習）」ON/OFF設定 */
  paymentPracticeEnabled?: boolean;
  /** HOME-12: 後方互換のプレイヤー服装スタイルID */
  playerOutfitId?: PlayerOutfitId;
  /** PHASE 6-TRAIN1a: 後方互換の電車切符所持数＆竹芝訪問履歴 */
  trainTransit?: TrainTransitSaveRecord;
  /** PHASE 6-ISLAND1b: 後方互換のしおかぜじま宝探し発見記録＆コンプリートボーナス受領状態 */
  islandTreasure?: IslandTreasureSaveRecord;
  /** PHASE 6-ISLAND2a: 後方互換のしおかぜじま水上バイク3コース自己ベスト・ランク・初回Sボーナス記録 */
  islandWatercraft?: IslandWatercraftSaveRecord;
  /** PHASE 6-ISLAND2b: 後方互換のしおかぜじま本格うみづり・図鑑・水族館納品記録 */
  islandFishing?: IslandFishingSaveRecord;
  /** PHASE 6-ISLAND3a: 後方互換の『消えた黒潮号と、しおかぜじまの真実』歴史ミステリー進行記録 */
  kuroshioMystery?: KuroshioMysterySaveRecord;
  /** PHASE 6-BUDDY1: 後方互換の近未来AI相棒ドローン「カッチョ」設定＆なかよし度記録 */
  buddyKaccho?: BuddySaveRecord;
  /** PHASE 7-ZF1: 後方互換の ZERO FRONTIER VRアリーナ利用制限・記録プロフィール */
  zeroFrontier?: ZeroFrontierSaveRecord;
}

const VALID_TIME_MODES = new Set<string>(['morning', 'day', 'sunset', 'night']);
const VALID_WEATHER_MODES = new Set<string>([
  'sunny',
  'cloudy',
  'drizzle',
  'rain',
  'fog',
]);
const VALID_SPAWN_PREFS = new Set<string>([
  'home_front',
  'home_bed',
  'city_center',
]);
const VALID_VEHICLE_TYPES = new Set<string>(['car', 'bike', 'bicycle']);
const VALID_PAINT_IDS = new Set<string>([
  'default',
  'midnight_blue',
  'crimson_red',
  'pearl_white',
  'champagne_gold',
  'matte_black',
  'emerald_green',
]);
const VALID_HORN_IDS = new Set<string>(['standard', 'sports', 'retro', 'melody']);
const VALID_UNLOCK_ITEM_IDS = new Set<string>([
  'paint_midnight_blue',
  'paint_crimson_red',
  'paint_pearl_white',
  'paint_champagne_gold',
  'paint_matte_black',
  'paint_emerald_green',
  'perk_car_delivery',
  'horn_sports',
  'horn_retro',
  'horn_melody',
]);

export const VALID_PLAYER_OUTFIT_IDS: ReadonlySet<string> = new Set<string>([
  'default',
  'urban_navy',
  'street_crimson',
  'resort_white',
  'forest_outdoor',
  'midnight_mode',
]);

export function sanitizePlayerOutfitId(raw: unknown): PlayerOutfitId {
  return typeof raw === 'string' && VALID_PLAYER_OUTFIT_IDS.has(raw)
    ? (raw as PlayerOutfitId)
    : 'default';
}

export function createDefaultProgression(
  initialWalletBalance = 1000,
): MissionProgressRecord {
  return {
    walletBalance: Math.max(0, Math.floor(initialWalletBalance)),
    totalEarnedYen: 0,
    deliveryClears: 0,
    busClears: 0,
    timeAttackClears: 0,
    bestTimeAttackMs: null,
    unlockedItemIds: [],
    selectedPaintId: 'default',
    selectedHornId: 'standard',
  };
}

function sanitizeNonNegativeInt(val: unknown, fallback = 0): number {
  if (typeof val !== 'number' || !Number.isFinite(val) || val < 0) {
    return fallback;
  }
  return Math.floor(val);
}

function sanitizeProgression(raw: unknown): MissionProgressRecord | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const p = raw as Record<string, unknown>;

  const unlockedSet = new Set<string>();
  if (Array.isArray(p.unlockedItemIds)) {
    for (let i = 0; i < p.unlockedItemIds.length; i += 1) {
      const id = p.unlockedItemIds[i];
      if (typeof id === 'string' && VALID_UNLOCK_ITEM_IDS.has(id)) {
        unlockedSet.add(id);
      }
    }
  }
  const unlockedItemIds = Array.from(unlockedSet);

  let selectedPaintId: CustomPaintId =
    typeof p.selectedPaintId === 'string' && VALID_PAINT_IDS.has(p.selectedPaintId)
      ? (p.selectedPaintId as CustomPaintId)
      : 'default';
  if (
    selectedPaintId !== 'default' &&
    !unlockedSet.has(`paint_${selectedPaintId}`)
  ) {
    selectedPaintId = 'default';
  }

  let selectedHornId: CustomHornId =
    typeof p.selectedHornId === 'string' && VALID_HORN_IDS.has(p.selectedHornId)
      ? (p.selectedHornId as CustomHornId)
      : 'standard';
  if (
    selectedHornId !== 'standard' &&
    !unlockedSet.has(`horn_${selectedHornId}`)
  ) {
    selectedHornId = 'standard';
  }

  const bestTimeAttackMs =
    typeof p.bestTimeAttackMs === 'number' &&
    Number.isFinite(p.bestTimeAttackMs) &&
    p.bestTimeAttackMs > 0
      ? Math.round(p.bestTimeAttackMs)
      : null;

  return {
    walletBalance: sanitizeNonNegativeInt(p.walletBalance, 1000),
    totalEarnedYen: sanitizeNonNegativeInt(p.totalEarnedYen, 0),
    deliveryClears: sanitizeNonNegativeInt(p.deliveryClears, 0),
    busClears: sanitizeNonNegativeInt(p.busClears, 0),
    timeAttackClears: sanitizeNonNegativeInt(p.timeAttackClears, 0),
    bestTimeAttackMs,
    unlockedItemIds,
    selectedPaintId,
    selectedHornId,
  };
}

const SAFE_RELATION_KEY_RE = /^[a-zA-Z0-9_-]{1,48}$/;
const SAFE_SEEN_FLAG_RE = /^[a-zA-Z0-9_.:-]{1,64}$/;
const MAX_NPC_RELATION_ENTRIES = 32;
const MAX_SEEN_FLAGS_PER_NPC = 64;
const MAX_NPC_TRUST = 100;
const MAX_NPC_STORY_STAGE = 10;

export function createDefaultNpcRelationRecord(): NpcRelationRecord {
  return {
    trust: 0,
    talkCount: 0,
    storyStage: 0,
    seenFlags: [],
  };
}

export function sanitizeNpcRelations(
  raw: unknown,
): Record<string, NpcRelationRecord> {
  const result: Record<string, NpcRelationRecord> = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return result;
  }
  const entries = Object.entries(raw as Record<string, unknown>);
  let accepted = 0;
  for (let i = 0; i < entries.length && accepted < MAX_NPC_RELATION_ENTRIES; i += 1) {
    const [npcId, val] = entries[i];
    if (!SAFE_RELATION_KEY_RE.test(npcId)) continue;
    if (!val || typeof val !== 'object' || Array.isArray(val)) continue;
    const rec = val as Record<string, unknown>;

    const trust = Math.min(MAX_NPC_TRUST, sanitizeNonNegativeInt(rec.trust, 0));
    const talkCount = sanitizeNonNegativeInt(rec.talkCount, 0);
    const storyStage = Math.min(
      MAX_NPC_STORY_STAGE,
      sanitizeNonNegativeInt(rec.storyStage, 0),
    );

    const seenSet = new Set<string>();
    if (Array.isArray(rec.seenFlags)) {
      for (
        let f = 0;
        f < rec.seenFlags.length && seenSet.size < MAX_SEEN_FLAGS_PER_NPC;
        f += 1
      ) {
        const flag = rec.seenFlags[f];
        if (typeof flag === 'string' && SAFE_SEEN_FLAG_RE.test(flag)) {
          seenSet.add(flag);
        }
      }
    }

    const lastTrustGainAt =
      typeof rec.lastTrustGainAt === 'number' &&
      Number.isFinite(rec.lastTrustGainAt) &&
      rec.lastTrustGainAt > 0
        ? Math.floor(rec.lastTrustGainAt)
        : undefined;

    result[npcId] =
      lastTrustGainAt !== undefined
        ? {
            trust,
            talkCount,
            storyStage,
            seenFlags: Array.from(seenSet),
            lastTrustGainAt,
          }
        : {
            trust,
            talkCount,
            storyStage,
            seenFlags: Array.from(seenSet),
          };
    accepted += 1;
  }
  return result;
}

export const MAX_BANK_HISTORY_RECORDS = 15;

export function createDefaultBankRecord(): BankSaveRecord {
  return {
    balance: 0,
    history: [],
  };
}

/**
 * PHASE 5-ATM1: 銀行口座セーブデータ（残高＋直近15件の入出金履歴）を無例外で検証・正規化する。
 * 旧セーブ（bank 欠損）や破損値に対しても安全に { balance: 0, history: [] } を返す。
 */
export function sanitizeBankRecord(raw: unknown): BankSaveRecord {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return createDefaultBankRecord();
  }
  const obj = raw as Record<string, unknown>;
  const balance = sanitizeNonNegativeInt(obj.balance, 0);
  const history: BankTransactionRecord[] = [];
  if (Array.isArray(obj.history)) {
    for (
      let i = 0;
      i < obj.history.length && history.length < MAX_BANK_HISTORY_RECORDS;
      i += 1
    ) {
      const item = obj.history[i];
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
      const rec = item as Record<string, unknown>;
      if (rec.type !== 'deposit' && rec.type !== 'withdraw') continue;
      if (
        typeof rec.amount !== 'number' ||
        !Number.isFinite(rec.amount) ||
        rec.amount <= 0
      ) {
        continue;
      }
      const amount = Math.floor(rec.amount);
      if (amount <= 0) continue;
      const balanceAfter = sanitizeNonNegativeInt(rec.balanceAfter, 0);
      const timestamp =
        typeof rec.timestamp === 'string' && rec.timestamp.length <= 64
          ? rec.timestamp
          : '';
      history.push({
        timestamp,
        type: rec.type,
        amount,
        balanceAfter,
      });
    }
  }
  return { balance, history };
}

const VALID_INVENTORY_ITEM_IDS = new Set<string>([
  'salmon_onigiri',
  'green_tea',
  'fresh_coffee',
  'karaage_skewer',
  'energy_drink',
  'makunouchi_bento',
]);
const MAX_INVENTORY_ITEM_STACK = 99;

export function createDefaultInventoryRecord(): KonbiniInventorySaveRecord {
  return {
    items: {},
  };
}

/**
 * PHASE 5-KONBINI2: コンビニ所持アイテムセーブデータを無例外で検証・正規化する。
 * 旧セーブ（inventory 欠損）や破損値・未知アイテムID・負数・小数は安全に空/除外へ吸収する。
 */
export function sanitizeInventoryRecord(raw: unknown): KonbiniInventorySaveRecord {
  const items: Record<string, number> = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { items };
  }
  const obj = raw as Record<string, unknown>;
  // `{ items: { ... } }` 形式（標準）と、フラットな Record<string, number> 形式の双方を安全に受容
  const source =
    obj.items && typeof obj.items === 'object' && !Array.isArray(obj.items)
      ? (obj.items as Record<string, unknown>)
      : obj;
  const entries = Object.entries(source);
  for (let i = 0; i < entries.length; i += 1) {
    const [itemId, countVal] = entries[i];
    if (!VALID_INVENTORY_ITEM_IDS.has(itemId)) continue;
    if (typeof countVal !== 'number' || !Number.isFinite(countVal)) continue;
    const count = Math.min(MAX_INVENTORY_ITEM_STACK, Math.floor(countVal));
    if (count > 0) {
      items[itemId] = count;
    }
  }
  return { items };
}

/**
 * 初期セーブデータ（未保存または破損時フォールバック用）を生成する。
 */
export function createDefaultSaveData(): GameSaveDataV1 {
  return {
    version: GAME_SAVE_VERSION,
    updatedAtIso: '',
    timeOfDay: 'day',
    weather: 'sunny',
    spawnAtHome: 'city_center',
    garage: {
      slots: [null, null, null, null],
      activeSlotIndex: null,
    },
    progression: createDefaultProgression(),
    npcRelations: {},
    bank: createDefaultBankRecord(),
    inventory: createDefaultInventoryRecord(),
    playerOutfitId: 'default',
    buddyKaccho: createDefaultBuddySave(),
    zeroFrontier: createDefaultZeroFrontierSave(),
  };
}

/**
 * 任意の未知オブジェクトを安全に検証・正規化して GameSaveDataV1 へ変換する。
 * 破損データ・旧スキーマ（5-HOME1のprogression未定義v1含む）・不正な列挙値・重複 vehicleId を完全に吸収し例外を投げない。
 */
export function sanitizeSaveData(
  raw: unknown,
  allowedVehicleIds?: ReadonlySet<string>,
): GameSaveDataV1 | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (obj.version !== GAME_SAVE_VERSION) return null;

  const timeOfDay: TimeOfDayMode =
    typeof obj.timeOfDay === 'string' && VALID_TIME_MODES.has(obj.timeOfDay)
      ? (obj.timeOfDay as TimeOfDayMode)
      : 'day';

  const weather: WeatherMode =
    typeof obj.weather === 'string' && VALID_WEATHER_MODES.has(obj.weather)
      ? (obj.weather as WeatherMode)
      : 'sunny';

  const spawnAtHome: HomeSpawnPreference =
    typeof obj.spawnAtHome === 'string' &&
    VALID_SPAWN_PREFS.has(obj.spawnAtHome)
      ? (obj.spawnAtHome as HomeSpawnPreference)
      : 'home_front';

  const updatedAtIso =
    typeof obj.updatedAtIso === 'string' && obj.updatedAtIso.length <= 64
      ? obj.updatedAtIso
      : '';

  const slots: Array<GarageSlotRecord | null> = [null, null, null, null];
  const seenVehicleIds = new Set<string>();
  let activeSlotIndex: number | null = null;

  if (obj.garage && typeof obj.garage === 'object') {
    const garageObj = obj.garage as Record<string, unknown>;
    if (Array.isArray(garageObj.slots)) {
      for (let i = 0; i < MAX_GARAGE_SLOTS; i += 1) {
        const entry = garageObj.slots[i];
        if (!entry || typeof entry !== 'object') continue;
        const rec = entry as Record<string, unknown>;
        if (typeof rec.vehicleId !== 'string' || rec.vehicleId.length === 0) {
          continue;
        }
        if (allowedVehicleIds && !allowedVehicleIds.has(rec.vehicleId)) {
          continue;
        }
        if (seenVehicleIds.has(rec.vehicleId)) {
          continue;
        }
        const displayName =
          typeof rec.displayName === 'string' && rec.displayName.length > 0
            ? rec.displayName.slice(0, 48)
            : rec.vehicleId;
        const vehicleType: VehicleType =
          typeof rec.vehicleType === 'string' &&
          VALID_VEHICLE_TYPES.has(rec.vehicleType)
            ? (rec.vehicleType as VehicleType)
            : 'car';
        const savedAtIso =
          typeof rec.savedAtIso === 'string' && rec.savedAtIso.length <= 64
            ? rec.savedAtIso
            : updatedAtIso;
        const accentColor =
          typeof rec.accentColor === 'string' &&
          /^#[0-9a-fA-F]{6}$/.test(rec.accentColor)
            ? rec.accentColor
            : undefined;

        seenVehicleIds.add(rec.vehicleId);
        slots[i] = {
          vehicleId: rec.vehicleId,
          displayName,
          vehicleType,
          accentColor,
          savedAtIso,
        };
      }
    }

    if (
      typeof garageObj.activeSlotIndex === 'number' &&
      Number.isInteger(garageObj.activeSlotIndex) &&
      garageObj.activeSlotIndex >= 0 &&
      garageObj.activeSlotIndex < MAX_GARAGE_SLOTS &&
      slots[garageObj.activeSlotIndex] !== null
    ) {
      activeSlotIndex = garageObj.activeSlotIndex;
    } else {
      // 有効スロットが残っている場合は先頭をアクティブにフォールバック
      for (let i = 0; i < MAX_GARAGE_SLOTS; i += 1) {
        if (slots[i] !== null) {
          activeSlotIndex = i;
          break;
        }
      }
    }
  }

  let coinSummary: { totalCollected: number } | undefined;
  if (obj.coinSummary && typeof obj.coinSummary === 'object') {
    const cs = obj.coinSummary as Record<string, unknown>;
    if (
      typeof cs.totalCollected === 'number' &&
      Number.isFinite(cs.totalCollected) &&
      cs.totalCollected >= 0
    ) {
      coinSummary = { totalCollected: Math.floor(cs.totalCollected) };
    }
  }

  const progression = sanitizeProgression(obj.progression);
  const npcRelations = sanitizeNpcRelations(obj.npcRelations);
  const bank = sanitizeBankRecord(obj.bank);
  const inventory = sanitizeInventoryRecord(obj.inventory);
  const paymentPracticeEnabled =
    typeof obj.paymentPracticeEnabled === 'boolean'
      ? obj.paymentPracticeEnabled
      : undefined;
  const playerOutfitId =
    obj.playerOutfitId !== undefined
      ? sanitizePlayerOutfitId(obj.playerOutfitId)
      : undefined;
  let trainTransit: TrainTransitSaveRecord | undefined;
  if (obj.trainTransit && typeof obj.trainTransit === 'object') {
    const tt = obj.trainTransit as Record<string, unknown>;
    const selectedCourse =
      tt.cruiseSelectedCourse === 'wildlife' ||
      tt.cruiseSelectedCourse === 'night_fireworks' ||
      tt.cruiseSelectedCourse === 'island_ferry'
        ? tt.cruiseSelectedCourse
        : undefined;
    trainTransit = {
      toTakeshibaTickets: Math.min(
        9,
        sanitizeNonNegativeInt(tt.toTakeshibaTickets, 0),
      ),
      toCityTickets: Math.min(9, sanitizeNonNegativeInt(tt.toCityTickets, 0)),
      ...(typeof tt.hasVisitedTakeshiba === 'boolean'
        ? { hasVisitedTakeshiba: tt.hasVisitedTakeshiba }
        : {}),
      ...(typeof tt.cruiseTickets === 'number'
        ? { cruiseTickets: Math.min(9, sanitizeNonNegativeInt(tt.cruiseTickets, 0)) }
        : {}),
      ...(typeof tt.cruiseWildlifeTickets === 'number'
        ? {
            cruiseWildlifeTickets: Math.min(
              9,
              sanitizeNonNegativeInt(tt.cruiseWildlifeTickets, 0),
            ),
          }
        : {}),
      ...(typeof tt.cruiseNightTickets === 'number'
        ? {
            cruiseNightTickets: Math.min(
              9,
              sanitizeNonNegativeInt(tt.cruiseNightTickets, 0),
            ),
          }
        : {}),
      ...(typeof tt.cruiseIslandFerryTickets === 'number'
        ? {
            cruiseIslandFerryTickets: Math.min(
              9,
              sanitizeNonNegativeInt(tt.cruiseIslandFerryTickets, 0),
            ),
          }
        : {}),
      ...(typeof tt.cruiseIslandReturnTickets === 'number'
        ? {
            cruiseIslandReturnTickets: Math.min(
              9,
              sanitizeNonNegativeInt(tt.cruiseIslandReturnTickets, 0),
            ),
          }
        : {}),
      ...(typeof tt.hasVisitedIsland === 'boolean'
        ? { hasVisitedIsland: tt.hasVisitedIsland }
        : {}),
      ...(selectedCourse !== undefined
        ? { cruiseSelectedCourse: selectedCourse }
        : {}),
      ...(typeof tt.cruiseDolphinDiscoveries === 'number'
        ? {
            cruiseDolphinDiscoveries: Math.min(
              9999,
              sanitizeNonNegativeInt(tt.cruiseDolphinDiscoveries, 0),
            ),
          }
        : {}),
      ...(typeof tt.cruiseWhaleDiscoveries === 'number'
        ? {
            cruiseWhaleDiscoveries: Math.min(
              9999,
              sanitizeNonNegativeInt(tt.cruiseWhaleDiscoveries, 0),
            ),
          }
        : {}),
      ...(typeof tt.cruiseNightPhotos === 'number'
        ? {
            cruiseNightPhotos: Math.min(
              9999,
              sanitizeNonNegativeInt(tt.cruiseNightPhotos, 0),
            ),
          }
        : {}),
    };
  }

  const islandTreasure =
    obj.islandTreasure !== undefined
      ? sanitizeIslandTreasureSave(obj.islandTreasure)
      : undefined;
  const islandWatercraft =
    obj.islandWatercraft !== undefined
      ? sanitizeIslandWatercraftSave(obj.islandWatercraft)
      : undefined;
  const islandFishing =
    obj.islandFishing !== undefined
      ? sanitizeIslandFishingSave(obj.islandFishing)
      : undefined;
  const kuroshioMystery =
    obj.kuroshioMystery !== undefined
      ? sanitizeKuroshioMysterySave(obj.kuroshioMystery)
      : undefined;
  const buddyKaccho = sanitizeBuddySave(obj.buddyKaccho);
  const zeroFrontier = sanitizeZeroFrontierSave(obj.zeroFrontier);

  return {
    version: GAME_SAVE_VERSION,
    updatedAtIso,
    timeOfDay,
    weather,
    spawnAtHome,
    garage: {
      slots,
      activeSlotIndex,
    },
    coinSummary,
    progression,
    npcRelations,
    bank,
    inventory,
    ...(paymentPracticeEnabled !== undefined ? { paymentPracticeEnabled } : {}),
    ...(playerOutfitId !== undefined ? { playerOutfitId } : {}),
    ...(trainTransit !== undefined ? { trainTransit } : {}),
    ...(islandTreasure !== undefined ? { islandTreasure } : {}),
    ...(islandWatercraft !== undefined ? { islandWatercraft } : {}),
    ...(islandFishing !== undefined ? { islandFishing } : {}),
    ...(kuroshioMystery !== undefined ? { kuroshioMystery } : {}),
    buddyKaccho,
    zeroFrontier,
  };
}

/**
 * localStorage からバージョン付きセーブデータを読み込む。
 * 未保存・プライベートモード・JSON破損時は安全に null を返す。
 */
export function loadGameSave(
  allowedVehicleIds?: ReadonlySet<string>,
): GameSaveDataV1 | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const rawText = window.localStorage.getItem(GAME_SAVE_STORAGE_KEY);
    if (!rawText) return null;
    const parsed: unknown = JSON.parse(rawText);
    return sanitizeSaveData(parsed, allowedVehicleIds);
  } catch {
    return null;
  }
}

/**
 * localStorage へバージョン付きセーブデータを書き込む。
 */
export function saveGameSave(data: GameSaveDataV1): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return false;
    const normalized = sanitizeSaveData(data) ?? createDefaultSaveData();
    normalized.updatedAtIso = new Date().toISOString();
    window.localStorage.setItem(
      GAME_SAVE_STORAGE_KEY,
      JSON.stringify(normalized),
    );
    return true;
  } catch {
    return false;
  }
}

/**
 * localStorage のセーブデータを初期化する。
 */
export function clearGameSave(): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return false;
    window.localStorage.removeItem(GAME_SAVE_STORAGE_KEY);
    return true;
  } catch {
    return false;
  }
}

/**
 * ISO 文字列を UI 表示用の簡潔なローカル時刻表記へ整形する。
 */
export function formatSaveTimestamp(iso: string): string {
  if (!iso) return '未セーブ';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '保存済み';
  const mo = String(d.getMonth() + 1).padStart(2, '0');
  const da = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${mo}/${da} ${hh}:${mm}`;
}
