import { useState, type PointerEvent as ReactPointerEvent } from 'react';
import { formatYen, type BankStatusSnapshot } from '../gameplay';
import { formatSaveTimestamp } from '../systems/saveSystem';

export interface AtmModalProps {
  bank: BankStatusSnapshot;
  walletBalance: number;
  onDeposit: (amount: number) => void;
  onWithdraw: (amount: number) => void;
  onClose: () => void;
}

const QUICK_AMOUNTS = [1000, 5000, 10000] as const;

/**
 * PHASE 5-ATM1: iPad 横画面優先・日本語コンビニ ATM 操作モーダル。
 * - キーボード入力不要のワンタップ金額ボタン（¥1,000 / ¥5,000 / ¥10,000 / 全額）。
 * - 預け入れ（手持ち現金 → 口座）／引き出し（口座 → 手持ち現金）タブ切替＆直近8件の取引履歴表示。
 * - ポインタ伝播を完全に遮断し、背面の仮想スティック・視点スワイプとの競合を防止する。
 */
export function AtmModal({
  bank,
  walletBalance,
  onDeposit,
  onWithdraw,
  onClose,
}: AtmModalProps) {
  const [mode, setMode] = useState<'deposit' | 'withdraw'>('deposit');

  if (!bank.modalOpen) return null;

  const stopProp = (e: ReactPointerEvent<HTMLElement>) => {
    e.stopPropagation();
  };

  const sourceBalance = mode === 'deposit' ? walletBalance : bank.balance;
  const recentHistory = bank.history.slice(0, 8);

  const handleAmountClick = (amount: number) => {
    if (amount <= 0) return;
    if (mode === 'deposit') {
      onDeposit(amount);
    } else {
      onWithdraw(amount);
    }
  };

  return (
    <div
      className="atm-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="コンビニ ATM"
      onPointerDown={stopProp}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="atm-modal-card" onPointerDown={stopProp}>
        <header className="atm-modal-header">
          <div className="atm-modal-title-group">
            <span className="atm-modal-badge">BANK ATM</span>
            <h2 className="atm-modal-title">北通りコンビニ ATM</h2>
          </div>
          <button
            type="button"
            className="atm-modal-close-btn"
            onClick={onClose}
            aria-label="ATMを閉じる"
          >
            閉じる
          </button>
        </header>

        <section className="atm-balance-grid" aria-label="残高表示">
          <div className="atm-balance-box is-cash">
            <span className="atm-balance-label">手持ち現金</span>
            <span className="atm-balance-value">{formatYen(walletBalance)}</span>
          </div>
          <div className="atm-balance-box is-bank">
            <span className="atm-balance-label">銀行口座残高</span>
            <span className="atm-balance-value">{formatYen(bank.balance)}</span>
          </div>
        </section>

        <div className="atm-security-note">
          口座に預けたお金は、警察に逮捕された際の罰金精算から守られます。
        </div>

        <div className="atm-mode-tabs" role="tablist" aria-label="取引種別">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'deposit'}
            className={`atm-mode-tab${mode === 'deposit' ? ' is-active is-deposit' : ''}`}
            onClick={() => setMode('deposit')}
          >
            預け入れ（現金 → 口座）
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'withdraw'}
            className={`atm-mode-tab${mode === 'withdraw' ? ' is-active is-withdraw' : ''}`}
            onClick={() => setMode('withdraw')}
          >
            引き出し（口座 → 現金）
          </button>
        </div>

        <div className="atm-body-columns">
          <section className="atm-action-pane" aria-label="金額選択">
            <div className="atm-section-label">
              {mode === 'deposit'
                ? '預け入れる金額をタップ'
                : '引き出す金額をタップ'}
            </div>
            <div className="atm-amount-grid">
              {QUICK_AMOUNTS.map((amt) => {
                const disabled = sourceBalance < amt;
                return (
                  <button
                    key={amt}
                    type="button"
                    className={`atm-amount-btn${mode === 'withdraw' ? ' is-withdraw' : ''}`}
                    disabled={disabled}
                    onClick={() => handleAmountClick(amt)}
                  >
                    <span className="atm-amount-main">{formatYen(amt)}</span>
                    <span className="atm-amount-sub">
                      {mode === 'deposit' ? '預入' : '引出'}
                    </span>
                  </button>
                );
              })}
              <button
                type="button"
                className={`atm-amount-btn is-all${mode === 'withdraw' ? ' is-withdraw' : ''}`}
                disabled={sourceBalance <= 0}
                onClick={() => handleAmountClick(sourceBalance)}
              >
                <span className="atm-amount-main">全額</span>
                <span className="atm-amount-sub">
                  {formatYen(sourceBalance)}
                </span>
              </button>
            </div>

            {bank.lastMessage && (
              <div
                className={`atm-feedback-banner is-${bank.lastMessageTone}`}
                role="status"
                aria-live="polite"
              >
                {bank.lastMessage}
              </div>
            )}
          </section>

          <section className="atm-history-pane" aria-label="直近の取引履歴">
            <div className="atm-section-label">直近の取引履歴</div>
            {recentHistory.length === 0 ? (
              <div className="atm-history-empty">取引履歴はまだありません</div>
            ) : (
              <ul className="atm-history-list">
                {recentHistory.map((item, idx) => (
                  <li
                    key={`${item.timestamp}_${item.type}_${item.amount}_${idx}`}
                    className="atm-history-row"
                  >
                    <span
                      className={`atm-history-tag is-${item.type}`}
                    >
                      {item.type === 'deposit' ? '預入' : '引出'}
                    </span>
                    <span className="atm-history-amount">
                      {item.type === 'deposit' ? '+' : '-'}
                      {formatYen(item.amount)}
                    </span>
                    <span className="atm-history-after">
                      残 {formatYen(item.balanceAfter)}
                    </span>
                    <span className="atm-history-time">
                      {formatSaveTimestamp(item.timestamp)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
