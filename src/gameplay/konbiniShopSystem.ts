import {
  createDefaultInventoryRecord,
  sanitizeInventoryRecord,
  type KonbiniInventorySaveRecord,
} from '../systems/saveSystem';
import {
  KONBINI_BASKET_MAX_PER_ITEM,
  KONBINI_BASKET_MAX_TOTAL_ITEMS,
  KONBINI_ENERGY_BOOST_DURATION_SEC,
  KONBINI_ENERGY_BOOST_MULTIPLIER,
  KONBINI_MAX_STACK_PER_ITEM,
  KONBINI_SHOP_ITEMS,
  getKonbiniShopItem,
  type KonbiniItemCategory,
  type KonbiniItemId,
  type KonbiniShelfZoneId,
  type KonbiniShopItemDef,
} from './konbiniShopData';
import { formatYen } from './wallet';

export const KONBINI_INVENTORY_STORAGE_KEY = 'my3dgame.inventory.v1';

/** 連打による二重引き落としを防ぐ購入クールダウン（ms） */
export const KONBINI_PURCHASE_COOLDOWN_MS = 280;

/** PHASE 5-KONBINI3a: 未精算のまま店外へ出た際の引き止め猶予時間（秒） */
export const KONBINI_UNPAID_GRACE_DURATION_SEC = 6.0;

/** PHASE 5-KONBINI3a: 入口自動ドア中央からこの距離（m）以上離れると即座に逃走確定・通報 */
export const KONBINI_UNPAID_FLEE_DISTANCE_METERS = 9.0;
export const KONBINI_UNPAID_FLEE_DISTANCE_SQ =
  KONBINI_UNPAID_FLEE_DISTANCE_METERS * KONBINI_UNPAID_FLEE_DISTANCE_METERS;

/**
 * WalletSystem との疎結合インタフェース（Node 22 ユニットテスト＆実機共通）。
 */
export interface KonbiniWalletPort {
  getBalance(): number;
  spend(amount: number): boolean;
  /** PHASE 5-KONBINI3b: 計算練習モード正解時のけいさんボーナス（還元）付与用（任意） */
  addBonus?(amount: number): number;
}

export type KonbiniModalMode = 'closed' | 'shelf' | 'register';

export type KonbiniUnpaidAlertPhase = 'none' | 'warning';

export type KonbiniUnpaidExitEvent =
  | 'none'
  | 'warning_started'
  | 'warning_tick'
  | 'returned_inside'
  | 'reported_escape';

export type KonbiniCheckoutMode = 'standard' | 'math_practice';

export interface KonbiniCheckoutLine {
  readonly item: KonbiniShopItemDef;
  readonly quantity: number;
  readonly subtotalYen: number;
}

export interface KonbiniCheckoutSummary {
  readonly lines: readonly KonbiniCheckoutLine[];
  readonly totalItemCount: number;
  readonly totalYen: number;
  readonly walletBalance: number;
  /** 購入後の残り予定残金（不足時は負値） */
  readonly remainingAfterYen: number;
  /** 不足額（足りている場合は 0） */
  readonly shortfallYen: number;
  readonly canAfford: boolean;
}

/**
 * PHASE 5-KONBINI3b（お金の計算練習モード）差し込み用の疎結合チェックアウトリクエスト。
 */
export interface KonbiniCheckoutRequest {
  readonly mode: KonbiniCheckoutMode;
  readonly summary: KonbiniCheckoutSummary;
  /** 将来の支払い金額・おつり練習モード用メタデータ */
  readonly tenderYen?: number;
}

export type KonbiniCheckoutValidator = (
  request: KonbiniCheckoutRequest,
) => { ok: boolean; message?: string };

export interface KonbiniCheckoutOptions {
  readonly mode?: KonbiniCheckoutMode;
  readonly tenderYen?: number;
  readonly validator?: KonbiniCheckoutValidator;
  /** PHASE 5-KONBINI3b: 計算練習モード正解時のけいさんボーナス（還元額・円） */
  readonly practiceBonusYen?: number;
  /** PHASE 5-KONBINI3b: 正解した出題種別（ログ・演出用） */
  readonly practiceChallengeKind?: string;
}

export type KonbiniBasketOpFailReason =
  | 'invalid_item'
  | 'item_limit'
  | 'basket_full'
  | 'stack_full'
  | 'empty';

export interface KonbiniBasketOpResult {
  ok: boolean;
  reason?: KonbiniBasketOpFailReason;
  item: KonbiniShopItemDef | null;
  itemBasketCount: number;
  basketTotalCount: number;
  basketTotalYen: number;
  message: string;
}

export type KonbiniCheckoutFailReason =
  | 'empty_basket'
  | 'cooldown'
  | 'insufficient_funds'
  | 'stack_full'
  | 'validation_failed'
  | 'spend_failed';

export interface KonbiniCheckoutResult {
  ok: boolean;
  reason?: KonbiniCheckoutFailReason;
  paidYen: number;
  /** PHASE 5-KONBINI3b: 計算練習モード正解で付与されたボーナス還元額（通常購入時は 0） */
  bonusYen: number;
  purchasedItemCount: number;
  walletBalance: number;
  message: string;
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
  nearbyShelfZoneId: KonbiniShelfZoneId | null;
  modalOpen: boolean;
  modalMode: KonbiniModalMode;
  activeShelfZoneId: KonbiniShelfZoneId | null;
  items: Record<KonbiniItemId, number>;
  totalItemCount: number;
  basket: Record<KonbiniItemId, number>;
  basketTotalCount: number;
  basketTotalYen: number;
  unpaidAlertPhase: KonbiniUnpaidAlertPhase;
  unpaidGraceRemainingSec: number;
  unpaidGraceDurationSec: number;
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
 * PHASE 5-KONBINI2 / 5-KONBINI3a: 北通りコンビニの陳列棚買い物カゴ・レジ一括精算・未精算持ち出し警告＆通報検知・
 * 所持アイテム管理・エナジードリンク一時ブースト・セーブ連携システム。
 * - Three.js 依存を持たない純粋 TypeScript 実装（Node 22 直接テスト対応）。
 * - 未精算カゴは一時セッション状態として管理し、既存セーブ `my3dgame.save.v1` の後方互換性を完全維持する。
 * - 連打による二重引き落とし防止（クールダウン＋再入ロック＋アトミック残高検証）。
 * - 次フェーズ `5-KONBINI3b`（お金の計算練習モード）を差し込める `KonbiniCheckoutOptions` / `validator` 疎結合構造。
 * - `tick()` および `updateUnpaidExitMonitor()` は毎フレーム新規オブジェクト確保 0。
 */
export class KonbiniShopSystem {
  private readonly counts: Record<KonbiniItemId, number> = createEmptyCounts();
  private readonly basket: Record<KonbiniItemId, number> = createEmptyCounts();
  private basketTotalCountCache = 0;
  private basketTotalYenCache = 0;

  private canOpenShop = false;
  private nearbyShelfZoneId: KonbiniShelfZoneId | null = null;
  private modalMode: KonbiniModalMode = 'closed';
  private activeShelfZoneId: KonbiniShelfZoneId | null = null;

  private isPurchasing = false;
  private lastPurchaseAtMs = -10000;

  private unpaidAlertPhase: KonbiniUnpaidAlertPhase = 'none';
  private unpaidGraceRemainingSec = 0;
  private lastReportedUnpaidSecCeil = 0;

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

  private recomputeBasketTotals(): void {
    let count = 0;
    let yen = 0;
    for (let i = 0; i < KONBINI_SHOP_ITEMS.length; i += 1) {
      const item = KONBINI_SHOP_ITEMS[i];
      const qty = this.basket[item.id];
      if (qty > 0) {
        count += qty;
        yen += qty * item.priceYen;
      }
    }
    this.basketTotalCountCache = count;
    this.basketTotalYenCache = yen;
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

  public getBasketItemCount(itemId: KonbiniItemId): number {
    return this.basket[itemId] ?? 0;
  }

  public getBasketTotalCount(): number {
    return this.basketTotalCountCache;
  }

  public getBasketTotalYen(): number {
    return this.basketTotalYenCache;
  }

  public getBasketLines(): KonbiniCheckoutLine[] {
    const lines: KonbiniCheckoutLine[] = [];
    for (let i = 0; i < KONBINI_SHOP_ITEMS.length; i += 1) {
      const item = KONBINI_SHOP_ITEMS[i];
      const quantity = this.basket[item.id];
      if (quantity > 0) {
        lines.push({
          item,
          quantity,
          subtotalYen: quantity * item.priceYen,
        });
      }
    }
    return lines;
  }

  /**
   * 現在のカゴ内容と手持ち現金から精算サマリーを構築する（棚パネル・レジ精算・5-KONBINI3b 計算練習モード共通）。
   */
  public buildCheckoutSummary(walletBalance: number): KonbiniCheckoutSummary {
    const safeWallet = Math.max(0, Math.floor(walletBalance));
    const lines = this.getBasketLines();
    const totalItemCount = this.basketTotalCountCache;
    const totalYen = this.basketTotalYenCache;
    const remainingAfterYen = safeWallet - totalYen;
    const shortfallYen = remainingAfterYen < 0 ? -remainingAfterYen : 0;
    return {
      lines,
      totalItemCount,
      totalYen,
      walletBalance: safeWallet,
      remainingAfterYen,
      shortfallYen,
      canAfford: totalItemCount > 0 && shortfallYen === 0,
    };
  }

  public isModalOpen(): boolean {
    return this.modalMode !== 'closed';
  }

  public getModalMode(): KonbiniModalMode {
    return this.modalMode;
  }

  public getActiveShelfZoneId(): KonbiniShelfZoneId | null {
    return this.activeShelfZoneId;
  }

  public getNearbyShelfZoneId(): KonbiniShelfZoneId | null {
    return this.nearbyShelfZoneId;
  }

  public canOpen(): boolean {
    return this.canOpenShop;
  }

  public isUnpaidAlertActive(): boolean {
    return this.unpaidAlertPhase === 'warning';
  }

  public getUnpaidAlertPhase(): KonbiniUnpaidAlertPhase {
    return this.unpaidAlertPhase;
  }

  public getUnpaidGraceRemainingSec(): number {
    return this.unpaidGraceRemainingSec;
  }

  public setCanOpenShop(canOpen: boolean): boolean {
    const changed = this.canOpenShop !== canOpen;
    this.canOpenShop = canOpen;
    return changed;
  }

  public setNearbyShelfZone(zoneId: KonbiniShelfZoneId | null): boolean {
    const changed = this.nearbyShelfZoneId !== zoneId;
    this.nearbyShelfZoneId = zoneId;
    return changed;
  }

  public openShelfModal(zoneId: KonbiniShelfZoneId): boolean {
    if (this.modalMode === 'shelf' && this.activeShelfZoneId === zoneId) {
      return false;
    }
    this.modalMode = 'shelf';
    this.activeShelfZoneId = zoneId;
    this.lastMessage = null;
    this.lastMessageTone = 'info';
    return true;
  }

  public openRegisterModal(): boolean {
    if (this.modalMode === 'register') return false;
    this.modalMode = 'register';
    this.activeShelfZoneId = null;
    this.lastMessage = null;
    this.lastMessageTone = 'info';
    return true;
  }

  /** 後方互換エイリアス（レジモーダルを開く） */
  public openModal(): boolean {
    return this.openRegisterModal();
  }

  public closeModal(): boolean {
    if (this.modalMode === 'closed') return false;
    this.modalMode = 'closed';
    this.activeShelfZoneId = null;
    this.lastMessage = null;
    this.lastMessageTone = 'info';
    return true;
  }

  /**
   * PHASE 5-KONBINI3a: 商品を買い物カゴへ 1 点追加する。
   * - 1品あたり上限（9個）・カゴ合計上限（20点）・所持数上限（99個）を安全ガード。
   */
  public addToBasket(itemId: string): KonbiniBasketOpResult {
    const item = getKonbiniShopItem(itemId);
    if (!item) {
      this.lastMessage = '商品が見つかりませんでした';
      this.lastMessageTone = 'error';
      return {
        ok: false,
        reason: 'invalid_item',
        item: null,
        itemBasketCount: 0,
        basketTotalCount: this.basketTotalCountCache,
        basketTotalYen: this.basketTotalYenCache,
        message: this.lastMessage,
      };
    }

    const curInBasket = this.basket[item.id];
    if (curInBasket >= KONBINI_BASKET_MAX_PER_ITEM) {
      this.lastMessage = `${item.name} は1回のお会計で ${KONBINI_BASKET_MAX_PER_ITEM}個までカゴに入れられます`;
      this.lastMessageTone = 'error';
      return {
        ok: false,
        reason: 'item_limit',
        item,
        itemBasketCount: curInBasket,
        basketTotalCount: this.basketTotalCountCache,
        basketTotalYen: this.basketTotalYenCache,
        message: this.lastMessage,
      };
    }

    if (this.basketTotalCountCache >= KONBINI_BASKET_MAX_TOTAL_ITEMS) {
      this.lastMessage = `買い物カゴは合計 ${KONBINI_BASKET_MAX_TOTAL_ITEMS}点まで入ります`;
      this.lastMessageTone = 'error';
      return {
        ok: false,
        reason: 'basket_full',
        item,
        itemBasketCount: curInBasket,
        basketTotalCount: this.basketTotalCountCache,
        basketTotalYen: this.basketTotalYenCache,
        message: this.lastMessage,
      };
    }

    if (this.counts[item.id] + curInBasket >= KONBINI_MAX_STACK_PER_ITEM) {
      this.lastMessage = `${item.name} はこれ以上持てません（上限 ${KONBINI_MAX_STACK_PER_ITEM}個）`;
      this.lastMessageTone = 'error';
      return {
        ok: false,
        reason: 'stack_full',
        item,
        itemBasketCount: curInBasket,
        basketTotalCount: this.basketTotalCountCache,
        basketTotalYen: this.basketTotalYenCache,
        message: this.lastMessage,
      };
    }

    this.basket[item.id] = curInBasket + 1;
    this.recomputeBasketTotals();
    this.lastMessage = `${item.icon} ${item.name} をカゴに入れました（カゴ合計 ${formatYen(this.basketTotalYenCache)}）`;
    this.lastMessageTone = 'info';
    return {
      ok: true,
      item,
      itemBasketCount: this.basket[item.id],
      basketTotalCount: this.basketTotalCountCache,
      basketTotalYen: this.basketTotalYenCache,
      message: this.lastMessage,
    };
  }

  /**
   * PHASE 5-KONBINI3a: 商品を買い物カゴから 1 点戻す（棚へ戻す扱い）。
   */
  public removeFromBasket(itemId: string): KonbiniBasketOpResult {
    const item = getKonbiniShopItem(itemId);
    if (!item) {
      this.lastMessage = '商品が見つかりませんでした';
      this.lastMessageTone = 'error';
      return {
        ok: false,
        reason: 'invalid_item',
        item: null,
        itemBasketCount: 0,
        basketTotalCount: this.basketTotalCountCache,
        basketTotalYen: this.basketTotalYenCache,
        message: this.lastMessage,
      };
    }

    const curInBasket = this.basket[item.id];
    if (curInBasket <= 0) {
      return {
        ok: false,
        reason: 'empty',
        item,
        itemBasketCount: 0,
        basketTotalCount: this.basketTotalCountCache,
        basketTotalYen: this.basketTotalYenCache,
        message: `${item.name} はカゴに入っていません`,
      };
    }

    this.basket[item.id] = curInBasket - 1;
    this.recomputeBasketTotals();
    if (this.basketTotalCountCache === 0) {
      this.unpaidAlertPhase = 'none';
      this.unpaidGraceRemainingSec = 0;
      this.lastReportedUnpaidSecCeil = 0;
    }
    this.lastMessage = `${item.icon} ${item.name} を棚に戻しました`;
    this.lastMessageTone = 'info';
    return {
      ok: true,
      item,
      itemBasketCount: this.basket[item.id],
      basketTotalCount: this.basketTotalCountCache,
      basketTotalYen: this.basketTotalYenCache,
      message: this.lastMessage,
    };
  }

  public clearBasket(): void {
    for (let i = 0; i < KONBINI_SHOP_ITEMS.length; i += 1) {
      this.basket[KONBINI_SHOP_ITEMS[i].id] = 0;
    }
    this.basketTotalCountCache = 0;
    this.basketTotalYenCache = 0;
    this.unpaidAlertPhase = 'none';
    this.unpaidGraceRemainingSec = 0;
    this.lastReportedUnpaidSecCeil = 0;
  }

  /**
   * PHASE 5-KONBINI3a: レジで買い物カゴ内の全商品を一括精算する。
   * - 連打による二重引き落とし防止（再入ロック＋280ms クールダウン）。
   * - 残高不足時は一切減額せず、店内 ATM 利用またはカゴ減算を案内。
   * - `options.validator` 経由で次フェーズ `5-KONBINI3b`（お金の計算練習モード）を疎結合に差し込み可能。
   */
  public checkoutBasket(
    wallet: KonbiniWalletPort,
    nowMs = nowTimestampMs(),
    options?: KonbiniCheckoutOptions,
  ): KonbiniCheckoutResult {
    const currentWallet = wallet.getBalance();
    if (
      this.isPurchasing ||
      nowMs - this.lastPurchaseAtMs < KONBINI_PURCHASE_COOLDOWN_MS
    ) {
      return {
        ok: false,
        reason: 'cooldown',
        paidYen: 0,
        bonusYen: 0,
        purchasedItemCount: 0,
        walletBalance: currentWallet,
        message: this.lastMessage ?? 'お会計を処理中です…',
      };
    }

    const summary = this.buildCheckoutSummary(currentWallet);
    if (summary.totalItemCount <= 0 || summary.totalYen <= 0) {
      this.lastMessage = 'カゴに商品が入っていません（店内の棚から選んでください）';
      this.lastMessageTone = 'info';
      return {
        ok: false,
        reason: 'empty_basket',
        paidYen: 0,
        bonusYen: 0,
        purchasedItemCount: 0,
        walletBalance: currentWallet,
        message: this.lastMessage,
      };
    }

    for (let i = 0; i < summary.lines.length; i += 1) {
      const line = summary.lines[i];
      if (this.counts[line.item.id] + line.quantity > KONBINI_MAX_STACK_PER_ITEM) {
        this.lastMessage = `${line.item.name} の所持上限（${KONBINI_MAX_STACK_PER_ITEM}個）を超えています`;
        this.lastMessageTone = 'error';
        return {
          ok: false,
          reason: 'stack_full',
          paidYen: 0,
          bonusYen: 0,
          purchasedItemCount: 0,
          walletBalance: currentWallet,
          message: this.lastMessage,
        };
      }
    }

    if (!summary.canAfford) {
      this.lastMessage = `お金が足りません（あと ${formatYen(summary.shortfallYen)} 不足・店内のATMで引き出すかカゴから商品を減らしてください）`;
      this.lastMessageTone = 'error';
      return {
        ok: false,
        reason: 'insufficient_funds',
        paidYen: 0,
        bonusYen: 0,
        purchasedItemCount: 0,
        walletBalance: currentWallet,
        message: this.lastMessage,
      };
    }

    if (options?.validator) {
      const validation = options.validator({
        mode: options.mode ?? 'standard',
        summary,
        tenderYen: options.tenderYen,
      });
      if (!validation.ok) {
        this.lastMessage = validation.message ?? 'お会計の確認が完了していません';
        this.lastMessageTone = 'error';
        return {
          ok: false,
          reason: 'validation_failed',
          paidYen: 0,
          bonusYen: 0,
          purchasedItemCount: 0,
          walletBalance: currentWallet,
          message: this.lastMessage,
        };
      }
    }

    this.isPurchasing = true;
    try {
      const paid = wallet.spend(summary.totalYen);
      if (!paid) {
        this.lastMessage =
          'お金が足りません（店内のATMで引き出すか、カゴから商品を減らしてください）';
        this.lastMessageTone = 'error';
        return {
          ok: false,
          reason: 'spend_failed',
          paidYen: 0,
          bonusYen: 0,
          purchasedItemCount: 0,
          walletBalance: wallet.getBalance(),
          message: this.lastMessage,
        };
      }

      this.lastPurchaseAtMs = nowMs;
      for (let i = 0; i < summary.lines.length; i += 1) {
        const line = summary.lines[i];
        this.counts[line.item.id] = Math.min(
          KONBINI_MAX_STACK_PER_ITEM,
          this.counts[line.item.id] + line.quantity,
        );
      }
      this.clearBasket();

      // PHASE 5-KONBINI3b: 計算練習モード正解時の「けいさんボーナス（還元）」を同一トランザクション内で1回限り付与
      // （安全上限: 50円・合計額の20%・合計額そのものを絶対に超えず、二重付与・無限金策を構造的に防止）
      let grantedBonusYen = 0;
      if (
        options?.mode === 'math_practice' &&
        typeof options.practiceBonusYen === 'number' &&
        Number.isFinite(options.practiceBonusYen) &&
        options.practiceBonusYen > 0 &&
        typeof wallet.addBonus === 'function'
      ) {
        const safeCap = Math.min(
          50,
          summary.totalYen,
          Math.max(10, Math.floor(summary.totalYen * 0.2)),
        );
        const requestedBonus = Math.min(
          safeCap,
          Math.floor(options.practiceBonusYen),
        );
        if (requestedBonus > 0) {
          grantedBonusYen = wallet.addBonus(requestedBonus);
        }
      }

      saveInventoryToLocalStorage(this.exportSaveRecord());

      if (grantedBonusYen > 0) {
        this.lastMessage = `🎉 せいかい＆お会計完了！（${summary.totalItemCount}点・合計 ${formatYen(summary.totalYen)}／🌟 けいさんボーナス +${formatYen(grantedBonusYen)} 還元！）`;
        this.lastMessageTone = 'success';
        this.toastMessage = `🎉 けいさんボーナス +${formatYen(grantedBonusYen)} 還元！（お会計 ${formatYen(summary.totalYen)}）`;
        this.toastSubText = 'もちものタブからいつでも食べたり飲んだりできます';
        this.toastUntilMs = nowMs + 3400;
      } else {
        this.lastMessage = `💴 お会計ありがとうございました！（${summary.totalItemCount}点・合計 ${formatYen(summary.totalYen)}）`;
        this.lastMessageTone = 'success';
        this.toastMessage = `💴 お会計完了（${summary.totalItemCount}点・${formatYen(summary.totalYen)}）`;
        this.toastSubText = 'もちものタブからいつでも食べたり飲んだりできます';
        this.toastUntilMs = nowMs + 2800;
      }

      return {
        ok: true,
        paidYen: summary.totalYen,
        bonusYen: grantedBonusYen,
        purchasedItemCount: summary.totalItemCount,
        walletBalance: wallet.getBalance(),
        message: this.lastMessage,
      };
    } finally {
      this.isPurchasing = false;
    }
  }

  /**
   * 単体購入（後方互換・テスト用）。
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
   * PHASE 5-KONBINI3a: 未精算持ち出し（万引き検知）→ 店員引き止め（6秒猶予）→ 店内復帰解除／逃走確定（6秒超過 or 入口から9m離脱）の
   * ゼロアロケーション監視ステップ。
   * - 店内にいる限り（ATM 利用含む）警告は絶対に発火しない。
   * - 逃走確定時は未精算カゴを安全に空へリセットし（不正アイテム増殖防止）、呼び出し元へ `'reported_escape'` を返す。
   */
  public updateUnpaidExitMonitor(
    dt: number,
    nowMs: number,
    isInsideKonbini: boolean,
    playerX: number,
    playerZ: number,
    isPlayingActive: boolean,
    doorCenterX = -19.936,
    doorCenterZ = -59.521,
  ): KonbiniUnpaidExitEvent {
    if (this.basketTotalCountCache <= 0) {
      if (this.unpaidAlertPhase !== 'none') {
        this.unpaidAlertPhase = 'none';
        this.unpaidGraceRemainingSec = 0;
        this.lastReportedUnpaidSecCeil = 0;
        return 'warning_tick';
      }
      return 'none';
    }

    if (!isPlayingActive) {
      return 'none';
    }

    if (isInsideKonbini) {
      if (this.unpaidAlertPhase === 'warning') {
        this.unpaidAlertPhase = 'none';
        this.unpaidGraceRemainingSec = 0;
        this.lastReportedUnpaidSecCeil = 0;
        this.toastMessage = '店員：「レジでお会計をお願いしますね！」';
        this.toastSubText = `カゴの中身はそのままです（${this.basketTotalCountCache}点・${formatYen(this.basketTotalYenCache)}）`;
        this.toastUntilMs = nowMs + 3200;
        return 'returned_inside';
      }
      return 'none';
    }

    // 店外にいる & 未精算カゴに1点以上入っている
    const dx = playerX - doorCenterX;
    const dz = playerZ - doorCenterZ;
    const distSq = dx * dx + dz * dz;

    if (this.unpaidAlertPhase === 'none') {
      // 店内から出た瞬間に引き止め警告開始
      if (distSq >= KONBINI_UNPAID_FLEE_DISTANCE_SQ) {
        this.clearBasket();
        this.modalMode = 'closed';
        this.activeShelfZoneId = null;
        this.toastMessage = null;
        this.toastSubText = null;
        return 'reported_escape';
      }
      this.unpaidAlertPhase = 'warning';
      this.unpaidGraceRemainingSec = KONBINI_UNPAID_GRACE_DURATION_SEC;
      this.lastReportedUnpaidSecCeil = Math.ceil(this.unpaidGraceRemainingSec);
      this.modalMode = 'closed';
      this.activeShelfZoneId = null;
      return 'warning_started';
    }

    // 警告猶予カウントダウン中
    const clampedDt = dt > 0 ? Math.min(dt, 0.25) : 0;
    this.unpaidGraceRemainingSec = Math.max(
      0,
      this.unpaidGraceRemainingSec - clampedDt,
    );

    if (
      this.unpaidGraceRemainingSec <= 0 ||
      distSq >= KONBINI_UNPAID_FLEE_DISTANCE_SQ
    ) {
      // 逃走確定: 慌ててカゴを落として逃げた扱いとして安全に空へリセット
      this.clearBasket();
      this.modalMode = 'closed';
      this.activeShelfZoneId = null;
      this.toastMessage = null;
      this.toastSubText = null;
      return 'reported_escape';
    }

    const secCeil = Math.ceil(this.unpaidGraceRemainingSec);
    if (secCeil !== this.lastReportedUnpaidSecCeil) {
      this.lastReportedUnpaidSecCeil = secCeil;
      return 'warning_tick';
    }

    return 'none';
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

  /**
   * PHASE 5-KONBINI3a: タイトル復帰・逮捕・車両乗車・自宅ワープ・セーブ再読込などの境界状態で
   * 一時的な未精算カゴ・引き止め警告タイマー・モーダル・近接状態を確実にクリアする（購入済みもちものは保護）。
   */
  public clearTransientSessionState(): void {
    this.clearBasket();
    this.modalMode = 'closed';
    this.activeShelfZoneId = null;
    this.nearbyShelfZoneId = null;
    this.canOpenShop = false;
    this.isPurchasing = false;
    this.lastMessage = null;
    this.lastMessageTone = 'info';
  }

  /** セーブデータ（my3dgame.save.v1）同期用の安全な出力（購入済み所持数 > 0 のみ記録・未精算カゴは除外） */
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

  /** セーブデータ復元時の同期（旧セーブ欠損・破損時は安全に空状態へ・未精算カゴや警告はクリア） */
  public syncFromSave(saved?: KonbiniInventorySaveRecord): void {
    this.applySanitizedInventory(sanitizeInventoryRecord(saved));
    this.clearTransientSessionState();
    this.speedBoostRemainingSec = 0;
    this.lastReportedBoostSecCeil = 0;
    this.toastMessage = null;
    this.toastSubText = null;
    saveInventoryToLocalStorage(this.exportSaveRecord());
  }

  /** NEW GAME / セーブ初期化時の完全リセット */
  public resetToInitial(): void {
    this.applySanitizedInventory(createDefaultInventoryRecord());
    this.clearTransientSessionState();
    this.lastPurchaseAtMs = -10000;
    this.speedBoostRemainingSec = 0;
    this.lastReportedBoostSecCeil = 0;
    this.toastMessage = null;
    this.toastSubText = null;
    this.toastUntilMs = 0;
    removeInventoryFromLocalStorage();
  }

  public getStatusSnapshot(): KonbiniShopStatusSnapshot {
    return {
      canOpenShop: this.canOpenShop,
      nearbyShelfZoneId: this.nearbyShelfZoneId,
      modalOpen: this.modalMode !== 'closed',
      modalMode: this.modalMode,
      activeShelfZoneId: this.activeShelfZoneId,
      items: {
        salmon_onigiri: this.counts.salmon_onigiri,
        green_tea: this.counts.green_tea,
        fresh_coffee: this.counts.fresh_coffee,
        karaage_skewer: this.counts.karaage_skewer,
        energy_drink: this.counts.energy_drink,
        makunouchi_bento: this.counts.makunouchi_bento,
      },
      totalItemCount: this.getTotalItemCount(),
      basket: {
        salmon_onigiri: this.basket.salmon_onigiri,
        green_tea: this.basket.green_tea,
        fresh_coffee: this.basket.fresh_coffee,
        karaage_skewer: this.basket.karaage_skewer,
        energy_drink: this.basket.energy_drink,
        makunouchi_bento: this.basket.makunouchi_bento,
      },
      basketTotalCount: this.basketTotalCountCache,
      basketTotalYen: this.basketTotalYenCache,
      unpaidAlertPhase: this.unpaidAlertPhase,
      unpaidGraceRemainingSec: this.unpaidGraceRemainingSec,
      unpaidGraceDurationSec: KONBINI_UNPAID_GRACE_DURATION_SEC,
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
  nearbyShelfZoneId: null,
  modalOpen: false,
  modalMode: 'closed',
  activeShelfZoneId: null,
  items: createEmptyCounts(),
  totalItemCount: 0,
  basket: createEmptyCounts(),
  basketTotalCount: 0,
  basketTotalYen: 0,
  unpaidAlertPhase: 'none',
  unpaidGraceRemainingSec: 0,
  unpaidGraceDurationSec: KONBINI_UNPAID_GRACE_DURATION_SEC,
  speedBoostRemainingSec: 0,
  speedBoostDurationSec: KONBINI_ENERGY_BOOST_DURATION_SEC,
  speedBoostMultiplier: KONBINI_ENERGY_BOOST_MULTIPLIER,
  lastMessage: null,
  lastMessageTone: 'info',
  toastMessage: null,
  toastSubText: null,
};
