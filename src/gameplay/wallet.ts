export interface WalletStatusSnapshot {
  /** 現在の所持金（localStorage 永続化） */
  balance: number;
  /** 直近の増減額（+100 / -500 等） */
  lastDelta: number;
  /** 直近の増減発生時刻 (performance.now() ms) */
  lastDeltaTimeMs: number;
}

export interface FineSettlementResult {
  requestedFine: number;
  paidAmount: number;
  remainingBalance: number;
  wasShortfall: boolean;
}

export const COIN_REWARD_YEN = 100;
const INITIAL_STARTER_BALANCE = 1000;
const STORAGE_KEY_WALLET_BALANCE = 'my3dgame.wallet.balance';

function loadSavedBalance(initialTotalCoins: number): number {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY_WALLET_BALANCE);
    if (raw !== null) {
      const parsed = Number.parseInt(raw, 10);
      if (Number.isFinite(parsed) && parsed >= 0) {
        return parsed;
      }
    }
  } catch {
    // プライベートブラウズ等でアクセス不可の場合は既定値を使用
  }
  const seeded = Math.max(
    INITIAL_STARTER_BALANCE,
    Math.max(0, Math.floor(initialTotalCoins)) * COIN_REWARD_YEN,
  );
  saveBalance(seeded);
  return seeded;
}

function saveBalance(balance: number): void {
  try {
    window.localStorage.setItem(
      STORAGE_KEY_WALLET_BALANCE,
      String(Math.max(0, Math.floor(balance))),
    );
  } catch {
    // 保存不可時は無視
  }
}

/** 金額を日本円表記（例: ¥1,500）へフォーマットする */
export function formatYen(amount: number): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(amount) ? amount : 0));
  return `¥${safe.toLocaleString('en-US')}`;
}

/**
 * PHASE 5-C1: 既存コイン収集および警察罰金精算と連動する所持金システム。
 * - localStorage へ自動永続化。
 * - コイン 1 枚獲得ごとに +¥100 加算。
 * - 逮捕時の罰金精算では残高不足時に ¥0 まで減額する。
 */
export class WalletSystem {
  private balance: number;
  private lastDelta = 0;
  private lastDeltaTimeMs = 0;

  constructor(initialTotalCoins = 0) {
    this.balance = loadSavedBalance(initialTotalCoins);
  }

  public getBalance(): number {
    return this.balance;
  }

  /** コイン収集に応じた報酬を加算する */
  public addCoinsReward(coinCount: number): number {
    const count = Math.max(0, Math.floor(coinCount));
    if (count <= 0) return 0;
    const reward = count * COIN_REWARD_YEN;
    this.balance += reward;
    this.lastDelta = reward;
    this.lastDeltaTimeMs = performance.now();
    saveBalance(this.balance);
    return reward;
  }

  /** PHASE 5-F2: 犬なでボーナス（+¥100）・景観スポット初発見ボーナス（+¥300）等の報酬を加算する */
  public addBonus(amount: number): number {
    const reward = Math.max(0, Math.floor(amount));
    if (reward <= 0) return 0;
    this.balance += reward;
    this.lastDelta = reward;
    this.lastDeltaTimeMs = performance.now();
    saveBalance(this.balance);
    return reward;
  }

  /** PHASE 5-F2: 自販機ドリンク購入（¥120）等の支払い。残高不足時は減額せず false を返す */
  public spend(amount: number): boolean {
    const cost = Math.max(0, Math.floor(amount));
    if (cost <= 0) return true;
    if (this.balance < cost) return false;
    this.balance -= cost;
    this.lastDelta = -cost;
    this.lastDeltaTimeMs = performance.now();
    saveBalance(this.balance);
    return true;
  }

  /** 逮捕時の罰金を精算する（残高不足時は 0 まで減額） */
  public deductFine(fineAmount: number): FineSettlementResult {
    const requestedFine = Math.max(0, Math.floor(fineAmount));
    const paidAmount = Math.min(this.balance, requestedFine);
    const wasShortfall = this.balance < requestedFine;
    this.balance = Math.max(0, this.balance - requestedFine);
    if (paidAmount > 0 || requestedFine > 0) {
      this.lastDelta = -paidAmount;
      this.lastDeltaTimeMs = performance.now();
    }
    saveBalance(this.balance);
    return {
      requestedFine,
      paidAmount,
      remainingBalance: this.balance,
      wasShortfall,
    };
  }

  /** PHASE 5-LOOP1: ローカルセーブ復元時に残高を同期する */
  public syncFromSave(savedBalance: number): void {
    const safe = Math.max(0, Math.floor(Number.isFinite(savedBalance) ? savedBalance : INITIAL_STARTER_BALANCE));
    this.balance = safe;
    saveBalance(this.balance);
  }

  /** PHASE 5-LOOP1: セーブ初期化時に所持金を初期値（¥1,000）へリセットする */
  public resetToInitial(): void {
    this.balance = INITIAL_STARTER_BALANCE;
    this.lastDelta = 0;
    this.lastDeltaTimeMs = 0;
    try {
      window.localStorage.removeItem(STORAGE_KEY_WALLET_BALANCE);
    } catch {
      // ignore
    }
    saveBalance(this.balance);
  }

  public getStatus(): WalletStatusSnapshot {
    return {
      balance: this.balance,
      lastDelta: this.lastDelta,
      lastDeltaTimeMs: this.lastDeltaTimeMs,
    };
  }
}
