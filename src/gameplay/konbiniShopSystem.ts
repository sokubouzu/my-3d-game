import {
  createDefaultInventoryRecord,
  sanitizeInventoryRecord,
  type KonbiniInventorySaveRecord,
} from '../systems/saveSystem';
import {
  KONBINI_ENERGY_BOOST_DURATION_SEC,
  KONBINI_ENERGY_BOOST_MULTIPLIER,
  KONBINI_MAX_STACK_PER_ITEM,
  KONBINI_SHOP_ITEMS,
  getKonbiniShopItem,
  type KonbiniItemCategory,
  type KonbiniItemId,
  type KonbiniShopItemDef,
} from './konbiniShopData';
import { formatYen } from './wallet';

export const KONBINI_INVENTORY_STORAGE_KEY = 'my3dgame.inventory.v1';

/** 連打による二重引き落としを防ぐ購入クールダウン（ms） */
export const KONBINI_PURCHASE_COOLDOWN_MS = 280;

/**
 * WalletSystem との疎結合インタフェース（Node 22 ユニットテスト＆実機共通）。
 */
export interface KonbiniWalletPort {
  getBalance(): number;
  spend(amount: number): boolean;
}

export type KonbiniPurchaseFailReason =
  | 'invalid_item'
  | 'cooldown'
  | 'insufficient_funds'
  | 'stack_full'
  | 'spend_failed';

export interface KonbiniPurchaseResult {
  ok: boolean;
  reason?: KonbiniPurchaseFailReason;
  item: KonbiniShopItemDef | null;
  newCount: number;
  walletBalance: number;
  message: string;
}

export type KonbiniUseFailReason = 'invalid_item' | 'out_of_stock';

export interface KonbiniUseResult {
  ok: boolean;
  reason?: KonbiniUseFailReason;
  item: KonbiniShopItemDef | null;
  category: KonbiniItemCategory | null;
  remainingCount: number;
  boostApplied: boolean;
  speedBoostRemainingSec: number;
  message: string;
}

export interface KonbiniShopStatusSnapshot {
  canOpenShop: boolean;
  modalOpen: boolean;
  items: Record<KonbiniItemId, number>;
  totalItemCount: number;
  speedBoostRemainingSec: number;
  speedBoostDurationSec: number;
  speedBoostMultiplier: number;
  lastMessage: string | null;
  lastMessageTone: 'success' | 'error' | 'info';
  toastMessage: string | null;
  toastSubText: string | null;
}

function loadInventoryFromLocalStorage(): KonbiniInventorySaveRecord | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(KONBINI_INVENTORY_STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return sanitizeInventoryRecord(parsed);
  } catch {
    return null;
  }
}

function saveInventoryToLocalStorage(record: KonbiniInventorySaveRecord): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(
      KONBINI_INVENTORY_STORAGE_KEY,
      JSON.stringify(record),
    );
  } catch {
    // プライベートブラウズ等で保存不可時は無視
  }
}

function removeInventoryFromLocalStorage(): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.removeItem(KONBINI_INVENTORY_STORAGE_KEY);
  } catch {
    // ignore
  }
}

function createEmptyCounts(): Record<KonbiniItemId, number> {
  return {
    salmon_onigiri: 0,
    green_tea: 0,
    fresh_coffee: 0,
    karaage_skewer: 0,
    energy_drink: 0,
    makunouchi_bento: 0,
  };
}

function nowTimestampMs(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

/**
 * PHASE 5-KONBINI2: 北通りコンビニの買い物・所持アイテム管理・エナジードリンク一時ブースト・セーブ連携システム。
 * - Three.js 依存を持たない純粋 TypeScript 実装（Node 22 直接テスト対応）。
 * - 連打による二重引き落とし防止（クールダウン＋再入ロック＋アトミック残高検証）。
 * - `tick()` は毎フレーム新規オブジェクト確保 0。
 */
export class KonbiniShopSystem {
  private readonly counts: Record<KonbiniItemId, number> = createEmptyCounts();
  private canOpenShop = false;
  private modalOpen = false;
  private isPurchasing = false;
  private lastPurchaseAtMs = -10000;

  private speedBoostRemainingSec = 0;
  private speedBoostDurationSec = KONBINI_ENERGY_BOOST_DURATION_SEC;
  private speedBoostMultiplier = KONBINI_ENERGY_BOOST_MULTIPLIER;
  private lastReportedBoostSecCeil = 0;

  private lastMessage: string | null = null;
  private lastMessageTone: 'success' | 'error' | 'info' = 'info';
  private toastMessage: string | null = null;
  private toastSubText: string | null = null;
  private toastUntilMs = 0;

  constructor(initialSavedInventory?: KonbiniInventorySaveRecord) {
    if (initialSavedInventory) {
      this.applySanitizedInventory(sanitizeInventoryRecord(initialSavedInventory));
      saveInventoryToLocalStorage(this.exportSaveRecord());
    } else {
      const stored = loadInventoryFromLocalStorage();
      if (stored) {
        this.applySanitizedInventory(stored);
      } else {
        this.applySanitizedInventory(createDefaultInventoryRecord());
      }
    }
  }

  private applySanitizedInventory(clean: KonbiniInventorySaveRecord): void {
    for (let i = 0; i < KONBINI_SHOP_ITEMS.length; i += 1) {
      const id = KONBINI_SHOP_ITEMS[i].id;
      const val = clean.items[id];
      this.counts[id] =
        typeof val === 'number' && Number.isFinite(val) && val > 0
          ? Math.min(KONBINI_MAX_STACK_PER_ITEM, Math.floor(val))
          : 0;
    }
  }

  public getItemCount(itemId: KonbiniItemId): number {
    return this.counts[itemId] ?? 0;
  }

  public getTotalItemCount(): number {
    let total = 0;
    for (let i = 0; i < KONBINI_SHOP_ITEMS.length; i += 1) {
      total += this.counts[KONBINI_SHOP_ITEMS[i].id];
    }
    return total;
  }

  public isModalOpen(): boolean {
    return this.modalOpen;
  }

  public canOpen(): boolean {
    return this.canOpenShop;
  }

  public setCanOpenShop(canOpen: boolean): boolean {
    const changed = this.canOpenShop !== canOpen;
    this.canOpenShop = canOpen;
    return changed;
  }

  public openModal(): boolean {
    if (this.modalOpen) return false;
    this.modalOpen = true;
    this.lastMessage = null;
    this.lastMessageTone = 'info';
    return true;
  }

  public closeModal(): boolean {
    if (!this.modalOpen) return false;
    this.modalOpen = false;
    this.lastMessage = null;
    this.lastMessageTone = 'info';
    return true;
  }

  /**
   * 商品を購入する。
   * - 連打による二重引き落とし防止（再入ロック＋280ms クールダウン）。
   * - 残高不足時は一切減額せず、店内 ATM 案内メッセージを返す。
   */
  public purchaseItem(
    itemId: string,
    wallet: KonbiniWalletPort,
    nowMs = nowTimestampMs(),
  ): KonbiniPurchaseResult {
    const item = getKonbiniShopItem(itemId);
    const currentWallet = wallet.getBalance();
    if (!item) {
      this.lastMessage = '商品が見つかりませんでした';
      this.lastMessageTone = 'error';
      return {
        ok: false,
        reason: 'invalid_item',
        item: null,
        newCount: 0,
        walletBalance: currentWallet,
        message: this.lastMessage,
      };
    }

    if (
      this.isPurchasing ||
      nowMs - this.lastPurchaseAtMs < KONBINI_PURCHASE_COOLDOWN_MS
    ) {
      return {
        ok: false,
        reason: 'cooldown',
        item,
        newCount: this.counts[item.id],
        walletBalance: currentWallet,
        message: this.lastMessage ?? '処理中です…',
      };
    }

    if (this.counts[item.id] >= KONBINI_MAX_STACK_PER_ITEM) {
      this.lastMessage = `${item.name} はこれ以上持てません（上限 ${KONBINI_MAX_STACK_PER_ITEM}個）`;
      this.lastMessageTone = 'error';
      return {
        ok: false,
        reason: 'stack_full',
        item,
        newCount: this.counts[item.id],
        walletBalance: currentWallet,
        message: this.lastMessage,
      };
    }

    if (currentWallet < item.priceYen) {
      this.lastMessage = `お金が足りません（店内のATMで引き出せます）`;
      this.lastMessageTone = 'error';
      return {
        ok: false,
        reason: 'insufficient_funds',
        item,
        newCount: this.counts[item.id],
        walletBalance: currentWallet,
        message: this.lastMessage,
      };
    }

    this.isPurchasing = true;
    try {
      const paid = wallet.spend(item.priceYen);
      if (!paid) {
        this.lastMessage = `お金が足りません（店内のATMで引き出せます）`;
        this.lastMessageTone = 'error';
        return {
          ok: false,
          reason: 'spend_failed',
          item,
          newCount: this.counts[item.id],
          walletBalance: wallet.getBalance(),
          message: this.lastMessage,
        };
      }

      this.lastPurchaseAtMs = nowMs;
      this.counts[item.id] += 1;
      saveInventoryToLocalStorage(this.exportSaveRecord());

      this.lastMessage = `${item.icon} ${item.name} を購入しました（${formatYen(item.priceYen)}）`;
      this.lastMessageTone = 'success';
      return {
        ok: true,
        item,
        newCount: this.counts[item.id],
        walletBalance: wallet.getBalance(),
        message: this.lastMessage,
      };
    } finally {
      this.isPurchasing = false;
    }
  }

  /**
   * 所持アイテムを1つ使用する（食べる／飲む）。
   * エナジードリンク使用時は 30 秒間 +18% 移動速度ブーストを付与（重複時は残り時間を 30 秒へリセット）。
   */
  public useItem(
    itemId: string,
    nowMs = nowTimestampMs(),
  ): KonbiniUseResult {
    const item = getKonbiniShopItem(itemId);
    if (!item) {
      this.lastMessage = 'アイテムが見つかりませんでした';
      this.lastMessageTone = 'error';
      return {
        ok: false,
        reason: 'invalid_item',
        item: null,
        category: null,
        remainingCount: 0,
        boostApplied: false,
        speedBoostRemainingSec: this.speedBoostRemainingSec,
        message: this.lastMessage,
      };
    }

    if (this.counts[item.id] <= 0) {
      this.lastMessage = `${item.name} を持っていません`;
      this.lastMessageTone = 'error';
      return {
        ok: false,
        reason: 'out_of_stock',
        item,
        category: item.category,
        remainingCount: 0,
        boostApplied: false,
        speedBoostRemainingSec: this.speedBoostRemainingSec,
        message: this.lastMessage,
      };
    }

    this.counts[item.id] -= 1;
    let boostApplied = false;
    if (item.speedBoostDurationSec > 0 && item.speedBoostMultiplier > 1.0) {
      this.speedBoostDurationSec = item.speedBoostDurationSec;
      this.speedBoostRemainingSec = item.speedBoostDurationSec;
      this.speedBoostMultiplier = item.speedBoostMultiplier;
      this.lastReportedBoostSecCeil = Math.ceil(this.speedBoostRemainingSec);
      boostApplied = true;
    }

    saveInventoryToLocalStorage(this.exportSaveRecord());

    this.lastMessage = `${item.icon} ${item.useMessage}`;
    this.lastMessageTone = 'success';
    this.toastMessage = `${item.icon} ${item.useMessage}`;
    this.toastSubText = boostApplied
      ? `移動速度 +${Math.round((item.speedBoostMultiplier - 1) * 100)}%（${Math.round(item.speedBoostDurationSec)}秒）`
      : `のこり ${this.counts[item.id]}個`;
    this.toastUntilMs = nowMs + 2800;

    return {
      ok: true,
      item,
      category: item.category,
      remainingCount: this.counts[item.id],
      boostApplied,
      speedBoostRemainingSec: this.speedBoostRemainingSec,
      message: this.lastMessage,
    };
  }

  /**
   * 毎フレームのタイマー更新（ゼロアロケーション）。
   * 表示更新が必要なフレームのみ true を返す。
   */
  public tick(dt: number, nowMs: number): boolean {
    let changed = false;

    if (this.speedBoostRemainingSec > 0 && dt > 0) {
      this.speedBoostRemainingSec = Math.max(0, this.speedBoostRemainingSec - dt);
      const secCeil = Math.ceil(this.speedBoostRemainingSec);
      if (secCeil !== this.lastReportedBoostSecCeil) {
        this.lastReportedBoostSecCeil = secCeil;
        changed = true;
      }
    }

    if (this.toastMessage !== null && nowMs >= this.toastUntilMs) {
      this.toastMessage = null;
      this.toastSubText = null;
      changed = true;
    }

    return changed;
  }

  public getPlayerSpeedMultiplier(): number {
    return this.speedBoostRemainingSec > 0 ? this.speedBoostMultiplier : 1.0;
  }

  public getSpeedBoostRemainingSec(): number {
    return this.speedBoostRemainingSec;
  }

  /** セーブデータ（my3dgame.save.v1）同期用の安全な出力（所持数 > 0 のみ記録） */
  public exportSaveRecord(): KonbiniInventorySaveRecord {
    const items: Record<string, number> = {};
    for (let i = 0; i < KONBINI_SHOP_ITEMS.length; i += 1) {
      const id = KONBINI_SHOP_ITEMS[i].id;
      const count = this.counts[id];
      if (count > 0) {
        items[id] = count;
      }
    }
    return { items };
  }

  /** セーブデータ復元時の同期（旧セーブ欠損・破損時は安全に空状態へ） */
  public syncFromSave(saved?: KonbiniInventorySaveRecord): void {
    this.applySanitizedInventory(sanitizeInventoryRecord(saved));
    this.speedBoostRemainingSec = 0;
    this.lastReportedBoostSecCeil = 0;
    this.toastMessage = null;
    this.toastSubText = null;
    saveInventoryToLocalStorage(this.exportSaveRecord());
  }

  /** NEW GAME / セーブ初期化時の完全リセット */
  public resetToInitial(): void {
    this.applySanitizedInventory(createDefaultInventoryRecord());
    this.modalOpen = false;
    this.canOpenShop = false;
    this.isPurchasing = false;
    this.lastPurchaseAtMs = -10000;
    this.speedBoostRemainingSec = 0;
    this.lastReportedBoostSecCeil = 0;
    this.lastMessage = null;
    this.lastMessageTone = 'info';
    this.toastMessage = null;
    this.toastSubText = null;
    this.toastUntilMs = 0;
    removeInventoryFromLocalStorage();
  }

  public getStatusSnapshot(): KonbiniShopStatusSnapshot {
    return {
      canOpenShop: this.canOpenShop,
      modalOpen: this.modalOpen,
      items: {
        salmon_onigiri: this.counts.salmon_onigiri,
        green_tea: this.counts.green_tea,
        fresh_coffee: this.counts.fresh_coffee,
        karaage_skewer: this.counts.karaage_skewer,
        energy_drink: this.counts.energy_drink,
        makunouchi_bento: this.counts.makunouchi_bento,
      },
      totalItemCount: this.getTotalItemCount(),
      speedBoostRemainingSec: this.speedBoostRemainingSec,
      speedBoostDurationSec: this.speedBoostDurationSec,
      speedBoostMultiplier: this.speedBoostMultiplier,
      lastMessage: this.lastMessage,
      lastMessageTone: this.lastMessageTone,
      toastMessage: this.toastMessage,
      toastSubText: this.toastSubText,
    };
  }
}

export const INITIAL_KONBINI_SHOP_STATUS: KonbiniShopStatusSnapshot = {
  canOpenShop: false,
  modalOpen: false,
  items: createEmptyCounts(),
  totalItemCount: 0,
  speedBoostRemainingSec: 0,
  speedBoostDurationSec: KONBINI_ENERGY_BOOST_DURATION_SEC,
  speedBoostMultiplier: KONBINI_ENERGY_BOOST_MULTIPLIER,
  lastMessage: null,
  lastMessageTone: 'info',
  toastMessage: null,
  toastSubText: null,
};
