import {
  MAX_BANK_HISTORY_RECORDS,
  createDefaultBankRecord,
  sanitizeBankRecord,
  type BankSaveRecord,
  type BankTransactionRecord,
  type BankTransactionType,
} from '../systems/saveSystem';
import { formatYen } from './wallet';

export const BANK_STORAGE_KEY = 'my3dgame.bank.v1';

/**
 * WalletSystem との疎結合インタフェース（Node 22 ユニットテスト＆実機共通）。
 * 既存の wallet.ts を一切変更せず、手持ち現金とのアトミックな相互移動を行う。
 */
export interface BankWalletPort {
  getBalance(): number;
  spend(amount: number): boolean;
  addBonus(amount: number): number;
}

export interface BankOperationResult {
  ok: boolean;
  type: BankTransactionType;
  amount: number;
  bankBalance: number;
  walletBalance: number;
  message: string;
}

export interface BankStatusSnapshot {
  balance: number;
  history: readonly BankTransactionRecord[];
  canUseAtm: boolean;
  modalOpen: boolean;
  lastMessage: string | null;
  lastMessageTone: 'success' | 'error' | 'info';
}

function loadBankFromLocalStorage(): BankSaveRecord | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(BANK_STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return sanitizeBankRecord(parsed);
  } catch {
    return null;
  }
}

function saveBankToLocalStorage(record: BankSaveRecord): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(BANK_STORAGE_KEY, JSON.stringify(record));
  } catch {
    // プライベートブラウズ等で保存不可時は無視
  }
}

function removeBankFromLocalStorage(): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.removeItem(BANK_STORAGE_KEY);
  } catch {
    // ignore
  }
}

function isValidPositiveIntegerAmount(amount: unknown): amount is number {
  return (
    typeof amount === 'number' &&
    Number.isFinite(amount) &&
    Number.isInteger(amount) &&
    amount > 0
  );
}

/**
 * PHASE 5-ATM1: 銀行口座システム（預入・引出・直近15件の入出金履歴・セーブ完全後方互換）。
 * - 既存の警察逮捕罰金は手持ち現金（wallet.ts）のみから精算されるため、
 *   稼いだお金をコンビニ ATM へ預けて守る遊びの循環が自然に成立する。
 * - Three.js 依存を持たない純粋 TypeScript 実装。
 */
export class BankSystem {
  private balance = 0;
  private history: BankTransactionRecord[] = [];
  private modalOpen = false;
  private canUseAtm = false;
  private lastMessage: string | null = null;
  private lastMessageTone: 'success' | 'error' | 'info' = 'info';

  constructor(initialSavedBank?: BankSaveRecord) {
    if (initialSavedBank) {
      const clean = sanitizeBankRecord(initialSavedBank);
      this.balance = clean.balance;
      this.history = clean.history;
      saveBankToLocalStorage(this.exportSaveRecord());
    } else {
      const stored = loadBankFromLocalStorage();
      if (stored) {
        this.balance = stored.balance;
        this.history = stored.history;
      } else {
        const def = createDefaultBankRecord();
        this.balance = def.balance;
        this.history = def.history;
      }
    }
  }

  public getBalance(): number {
    return this.balance;
  }

  public getHistory(): readonly BankTransactionRecord[] {
    return this.history;
  }

  public isModalOpen(): boolean {
    return this.modalOpen;
  }

  public canOpenAtm(): boolean {
    return this.canUseAtm;
  }

  public setCanUseAtm(canUse: boolean): boolean {
    const changed = this.canUseAtm !== canUse;
    this.canUseAtm = canUse;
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
   * 預入（手持ち現金 → 銀行口座）。
   * 負数・0・小数・NaN・残高不足時は一切状態を変更せず失敗を返す。
   */
  public deposit(
    amount: number,
    wallet: BankWalletPort,
    nowIso?: string,
  ): BankOperationResult {
    const currentWallet = wallet.getBalance();
    if (!isValidPositiveIntegerAmount(amount)) {
      this.lastMessage = '有効な金額を指定してください';
      this.lastMessageTone = 'error';
      return {
        ok: false,
        type: 'deposit',
        amount: 0,
        bankBalance: this.balance,
        walletBalance: currentWallet,
        message: this.lastMessage,
      };
    }

    if (currentWallet < amount) {
      this.lastMessage = `手持ち現金が不足しています（所持: ${formatYen(currentWallet)}）`;
      this.lastMessageTone = 'error';
      return {
        ok: false,
        type: 'deposit',
        amount,
        bankBalance: this.balance,
        walletBalance: currentWallet,
        message: this.lastMessage,
      };
    }

    // アトミック精算：まず手持ち現金を減額し、成功した場合のみ口座へ加算
    const spent = wallet.spend(amount);
    if (!spent) {
      this.lastMessage = '手持ち現金が不足しています';
      this.lastMessageTone = 'error';
      return {
        ok: false,
        type: 'deposit',
        amount,
        bankBalance: this.balance,
        walletBalance: wallet.getBalance(),
        message: this.lastMessage,
      };
    }

    this.balance += amount;
    this.pushHistory({
      timestamp: nowIso ?? new Date().toISOString(),
      type: 'deposit',
      amount,
      balanceAfter: this.balance,
    });
    saveBankToLocalStorage(this.exportSaveRecord());

    this.lastMessage = `${formatYen(amount)} を口座に預け入れました`;
    this.lastMessageTone = 'success';
    return {
      ok: true,
      type: 'deposit',
      amount,
      bankBalance: this.balance,
      walletBalance: wallet.getBalance(),
      message: this.lastMessage,
    };
  }

  /**
   * 引出（銀行口座 → 手持ち現金）。
   * 負数・0・小数・NaN・口座残高不足時は一切状態を変更せず失敗を返す。
   */
  public withdraw(
    amount: number,
    wallet: BankWalletPort,
    nowIso?: string,
  ): BankOperationResult {
    const currentWallet = wallet.getBalance();
    if (!isValidPositiveIntegerAmount(amount)) {
      this.lastMessage = '有効な金額を指定してください';
      this.lastMessageTone = 'error';
      return {
        ok: false,
        type: 'withdraw',
        amount: 0,
        bankBalance: this.balance,
        walletBalance: currentWallet,
        message: this.lastMessage,
      };
    }

    if (this.balance < amount) {
      this.lastMessage = `口座残高が不足しています（残高: ${formatYen(this.balance)}）`;
      this.lastMessageTone = 'error';
      return {
        ok: false,
        type: 'withdraw',
        amount,
        bankBalance: this.balance,
        walletBalance: currentWallet,
        message: this.lastMessage,
      };
    }

    this.balance -= amount;
    wallet.addBonus(amount);
    this.pushHistory({
      timestamp: nowIso ?? new Date().toISOString(),
      type: 'withdraw',
      amount,
      balanceAfter: this.balance,
    });
    saveBankToLocalStorage(this.exportSaveRecord());

    this.lastMessage = `${formatYen(amount)} を口座から引き出しました`;
    this.lastMessageTone = 'success';
    return {
      ok: true,
      type: 'withdraw',
      amount,
      bankBalance: this.balance,
      walletBalance: wallet.getBalance(),
      message: this.lastMessage,
    };
  }

  /** セーブデータ（my3dgame.save.v1）同期用の安全なディープコピー出力 */
  public exportSaveRecord(): BankSaveRecord {
    return {
      balance: this.balance,
      history: this.history.map((item) => ({
        timestamp: item.timestamp,
        type: item.type,
        amount: item.amount,
        balanceAfter: item.balanceAfter,
      })),
    };
  }

  /** セーブデータ復元時の同期（旧セーブ欠損・破損時は安全に 0円・空履歴へ） */
  public syncFromSave(saved?: BankSaveRecord): void {
    const clean = sanitizeBankRecord(saved);
    this.balance = clean.balance;
    this.history = clean.history;
    saveBankToLocalStorage(this.exportSaveRecord());
  }

  /** NEW GAME / セーブ初期化時の完全リセット */
  public resetToInitial(): void {
    this.balance = 0;
    this.history = [];
    this.modalOpen = false;
    this.lastMessage = null;
    this.lastMessageTone = 'info';
    removeBankFromLocalStorage();
  }

  public getStatusSnapshot(): BankStatusSnapshot {
    return {
      balance: this.balance,
      history: this.history.slice(),
      canUseAtm: this.canUseAtm,
      modalOpen: this.modalOpen,
      lastMessage: this.lastMessage,
      lastMessageTone: this.lastMessageTone,
    };
  }

  private pushHistory(entry: BankTransactionRecord): void {
    this.history.unshift(entry);
    if (this.history.length > MAX_BANK_HISTORY_RECORDS) {
      this.history.length = MAX_BANK_HISTORY_RECORDS;
    }
  }
}

export const INITIAL_BANK_STATUS: BankStatusSnapshot = {
  balance: 0,
  history: [],
  canUseAtm: false,
  modalOpen: false,
  lastMessage: null,
  lastMessageTone: 'info',
};
