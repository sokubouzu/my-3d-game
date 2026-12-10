import { useState, type PointerEvent as ReactPointerEvent } from 'react';
import {
  KONBINI_SHOP_ITEMS,
  formatYen,
  type KonbiniShopStatusSnapshot,
} from '../gameplay';

export interface KonbiniShopModalProps {
  shop: KonbiniShopStatusSnapshot;
  walletBalance: number;
  onBuy: (itemId: string) => void;
  onUse: (itemId: string) => void;
  onClose: () => void;
}

/**
 * PHASE 5-KONBINI2: iPad・スマホ横画面優先・日本語コンビニ買い物＆もちもの使用モーダル。
 * - 「買う」タブで6品を購入（残高不足時は店内 ATM 案内メッセージを表示、連打二重引き落としはシステム側で防止）。
 * - 「もちもの・使う」タブで所持数確認と「食べる／飲む」使用が可能（HUD を圧迫しない構成）。
 * - ポインタ伝播を完全に遮断し、背面の仮想スティック・視点スワイプとの競合を防止する。
 */
export function KonbiniShopModal({
  shop,
  walletBalance,
  onBuy,
  onUse,
  onClose,
}: KonbiniShopModalProps) {
  const [tab, setTab] = useState<'buy' | 'bag'>('buy');

  if (!shop.modalOpen) return null;

  const stopProp = (e: ReactPointerEvent<HTMLElement>) => {
    e.stopPropagation();
  };

  const ownedItems = KONBINI_SHOP_ITEMS.filter(
    (item) => (shop.items[item.id] ?? 0) > 0,
  );
  const boostSecCeil = Math.ceil(shop.speedBoostRemainingSec);

  return (
    <div
      className="konbini-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="北通りコンビニ レジ"
      onPointerDown={stopProp}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="konbini-modal-card" onPointerDown={stopProp}>
        <header className="konbini-modal-header">
          <div className="konbini-modal-title-group">
            <span className="konbini-modal-badge">KONBINI</span>
            <h2 className="konbini-modal-title">北通りコンビニ レジ</h2>
          </div>
          <button
            type="button"
            className="konbini-modal-close-btn"
            onClick={onClose}
            aria-label="コンビニレジを閉じる"
          >
            閉じる
          </button>
        </header>

        <section className="konbini-summary-bar" aria-label="所持金と持ち物">
          <div className="konbini-summary-pill is-cash">
            <span className="konbini-summary-label">手持ち現金</span>
            <span className="konbini-summary-value">{formatYen(walletBalance)}</span>
          </div>
          <div className="konbini-summary-pill is-bag">
            <span className="konbini-summary-label">もちもの合計</span>
            <span className="konbini-summary-value">{shop.totalItemCount} 個</span>
          </div>
          {boostSecCeil > 0 && (
            <div className="konbini-summary-pill is-boost">
              <span className="konbini-summary-label">⚡ スピードUP</span>
              <span className="konbini-summary-value">残り {boostSecCeil}秒</span>
            </div>
          )}
        </section>

        <div className="konbini-tabs" role="tablist" aria-label="ショップメニュー">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'buy'}
            className={`konbini-tab${tab === 'buy' ? ' is-active is-buy' : ''}`}
            onClick={() => setTab('buy')}
          >
            🛒 買う（全{KONBINI_SHOP_ITEMS.length}品）
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'bag'}
            className={`konbini-tab${tab === 'bag' ? ' is-active is-bag' : ''}`}
            onClick={() => setTab('bag')}
          >
            🎒 もちもの・使う（{shop.totalItemCount}）
          </button>
        </div>

        {shop.lastMessage && (
          <div
            className={`konbini-feedback-banner is-${shop.lastMessageTone}`}
            role="status"
            aria-live="polite"
          >
            {shop.lastMessage}
          </div>
        )}

        {tab === 'buy' ? (
          <section className="konbini-item-grid" aria-label="商品一覧">
            {KONBINI_SHOP_ITEMS.map((item) => {
              const owned = shop.items[item.id] ?? 0;
              const canAfford = walletBalance >= item.priceYen;
              return (
                <article
                  key={item.id}
                  className={`konbini-item-card${!canAfford ? ' is-short' : ''}`}
                >
                  <div className="konbini-item-head">
                    <span className="konbini-item-icon" aria-hidden="true">
                      {item.icon}
                    </span>
                    <div className="konbini-item-titles">
                      <div className="konbini-item-name">{item.name}</div>
                      <div className="konbini-item-price">
                        {formatYen(item.priceYen)}
                      </div>
                    </div>
                    {owned > 0 && (
                      <span className="konbini-owned-badge">所持 {owned}</span>
                    )}
                  </div>
                  <p className="konbini-item-desc">{item.description}</p>
                  <button
                    type="button"
                    className={`konbini-action-btn is-buy${
                      !canAfford ? ' is-insufficient' : ''
                    }`}
                    onClick={() => onBuy(item.id)}
                  >
                    {canAfford ? '購入する' : '残高不足（ATMで引出可）'}
                  </button>
                </article>
              );
            })}
          </section>
        ) : (
          <section className="konbini-bag-pane" aria-label="所持アイテム一覧">
            {ownedItems.length === 0 ? (
              <div className="konbini-bag-empty">
                まだ商品を持っていません。「買う」タブから購入できます。
              </div>
            ) : (
              <div className="konbini-item-grid">
                {ownedItems.map((item) => {
                  const owned = shop.items[item.id] ?? 0;
                  return (
                    <article key={item.id} className="konbini-item-card is-owned">
                      <div className="konbini-item-head">
                        <span className="konbini-item-icon" aria-hidden="true">
                          {item.icon}
                        </span>
                        <div className="konbini-item-titles">
                          <div className="konbini-item-name">{item.name}</div>
                          <div className="konbini-item-count">所持 {owned} 個</div>
                        </div>
                      </div>
                      <p className="konbini-item-desc">{item.description}</p>
                      <button
                        type="button"
                        className={`konbini-action-btn is-use is-${item.category}`}
                        onClick={() => onUse(item.id)}
                      >
                        {item.actionLabel}
                      </button>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
