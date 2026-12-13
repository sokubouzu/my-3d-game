import {
  useEffect,
  useMemo,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type TouchEvent as ReactTouchEvent,
} from 'react';
import {
  KONBINI_BASKET_MAX_PER_ITEM,
  KONBINI_BASKET_MAX_TOTAL_ITEMS,
  KONBINI_MAX_STACK_PER_ITEM,
  KONBINI_SHOP_ITEMS,
  formatYen,
  getKonbiniItemsByShelfZone,
  getKonbiniShelfZone,
  type KonbiniCheckoutLine,
  type KonbiniCheckoutSummary,
  type KonbiniShopStatusSnapshot,
} from '../gameplay';
import {
  PaymentPracticePanel,
  type PaymentPracticeChallengeKind,
  type PaymentPracticeCompletionPayload,
  type PaymentPracticeLineItem,
  type PaymentPracticeSeKind,
} from './paymentPractice';

/**
 * PHASE 5-KONBINI3b（お金の計算練習モード）を疎結合に差し込むためのレジ精算パネル描画コンテキスト。
 */
export interface KonbiniRegisterCheckoutRenderContext {
  readonly summary: KonbiniCheckoutSummary;
  readonly onRemoveFromBasket: (itemId: string) => void;
  readonly onCheckout: () => void;
}

export interface KonbiniShopModalProps {
  shop: KonbiniShopStatusSnapshot;
  walletBalance: number;
  /** PHASE 5-KONBINI3b: けいさんモード（お金の計算練習）ON/OFF */
  paymentPracticeMode?: boolean;
  /** PHASE 5-KONBINI3b: レジ画面からのワンタップ ON/OFF 切替コールバック */
  onTogglePaymentPracticeMode?: (enabled: boolean) => void;
  onAddToBasket: (itemId: string) => void;
  onRemoveFromBasket: (itemId: string) => void;
  onCheckout: () => void;
  /** PHASE 5-KONBINI3b: 計算練習正解後のボーナス付き精算コールバック */
  onCheckoutWithPractice?: (payload: PaymentPracticeCompletionPayload) => void;
  /** PHASE 5-KONBINI3b: 計算練習UI用の軽量単発SEコールバック */
  onPlayPracticeSe?: (kind: PaymentPracticeSeKind) => void;
  onUse: (itemId: string) => void;
  onClose: () => void;
  /** 拡張スロット：レジ精算エリアを差し替え可能 */
  renderCheckoutBody?: (
    ctx: KonbiniRegisterCheckoutRenderContext,
  ) => ReactNode;
}

function buildModalCheckoutSummary(
  shop: KonbiniShopStatusSnapshot,
  walletBalance: number,
): KonbiniCheckoutSummary {
  const safeWallet = Math.max(0, Math.floor(walletBalance));
  const lines: KonbiniCheckoutLine[] = [];
  for (let i = 0; i < KONBINI_SHOP_ITEMS.length; i += 1) {
    const item = KONBINI_SHOP_ITEMS[i];
    const quantity = shop.basket[item.id] ?? 0;
    if (quantity > 0) {
      lines.push({
        item,
        quantity,
        subtotalYen: quantity * item.priceYen,
      });
    }
  }
  const remainingAfterYen = safeWallet - shop.basketTotalYen;
  const shortfallYen = remainingAfterYen < 0 ? -remainingAfterYen : 0;
  return {
    lines,
    totalItemCount: shop.basketTotalCount,
    totalYen: shop.basketTotalYen,
    walletBalance: safeWallet,
    remainingAfterYen,
    shortfallYen,
    canAfford: shop.basketTotalCount > 0 && shortfallYen === 0,
  };
}

/**
 * PHASE 5-KONBINI2 / 5-KONBINI3a / 5-KONBINI3b: iPad・スマホ横画面優先・日本語コンビニ棚選択／レジ精算＆もちものモーダル。
 * - 棚モード（`modalMode === 'shelf'`）: 冷蔵ケース／食品棚／ホット＆コーヒーの各棚商品を表示し、
 *   手持ち現金・カゴ合計・残り予定残金（不足時は赤表示）を確認しながらカゴへ出し入れ可能。
 * - レジモード（`modalMode === 'register'`）: カゴあり時は「レジ精算」タブ、空時は「もちもの・使う」タブを初期表示。
 *   「けいさんモード（ON/OFF）」をワンタップ切替でき、ON時は共通モジュール `PaymentPracticePanel` で
 *   合計・お釣りクイズや硬貨・お札支払い練習＋正解ボーナス還元を体験できる。OFF時は従来の即時購入を維持。
 * - ポインタ・タッチ伝播を完全に遮断し、背面の仮想スティック・視点スワイプとの競合を防止する。
 */
export function KonbiniShopModal({
  shop,
  walletBalance,
  paymentPracticeMode = false,
  onTogglePaymentPracticeMode,
  onAddToBasket,
  onRemoveFromBasket,
  onCheckout,
  onCheckoutWithPractice,
  onPlayPracticeSe,
  onUse,
  onClose,
  renderCheckoutBody,
}: KonbiniShopModalProps) {
  const [registerTab, setRegisterTab] = useState<'checkout' | 'bag'>('checkout');
  const [activePracticeKind, setActivePracticeKind] =
    useState<PaymentPracticeChallengeKind | null>(null);

  // レジモーダルを開いた瞬間、カゴに商品があれば精算タブ、空ならもちものタブを初期選択
  useEffect(() => {
    if (shop.modalOpen && shop.modalMode === 'register') {
      setRegisterTab(shop.basketTotalCount > 0 ? 'checkout' : 'bag');
    }
  }, [shop.modalOpen, shop.modalMode]);

  const summary = useMemo(
    () => buildModalCheckoutSummary(shop, walletBalance),
    [shop, walletBalance],
  );

  const practiceItems: readonly PaymentPracticeLineItem[] = useMemo(
    () =>
      summary.lines.map((line) => ({
        id: line.item.id,
        name: line.item.name,
        icon: line.item.icon,
        unitPriceYen: line.item.priceYen,
        quantity: line.quantity,
        subtotalYen: line.subtotalYen,
      })),
    [summary.lines],
  );

  if (!shop.modalOpen || shop.modalMode === 'closed') return null;

  const stopProp = (e: ReactPointerEvent<HTMLElement>) => {
    e.stopPropagation();
  };
  const stopTouch = (e: ReactTouchEvent<HTMLElement>) => {
    e.stopPropagation();
  };

  const ownedItems = KONBINI_SHOP_ITEMS.filter(
    (item) => (shop.items[item.id] ?? 0) > 0,
  );
  const boostSecCeil = Math.ceil(shop.speedBoostRemainingSec);
  const isShelfMode = shop.modalMode === 'shelf';
  const activeShelfZone = isShelfMode
    ? getKonbiniShelfZone(shop.activeShelfZoneId)
    : null;
  const shelfItems = activeShelfZone
    ? getKonbiniItemsByShelfZone(activeShelfZone.id)
    : [];

  const isBudgetOver = summary.shortfallYen > 0;
  const hideSummaryTotalForQuiz =
    !isShelfMode &&
    registerTab === 'checkout' &&
    paymentPracticeMode &&
    activePracticeKind === 'total_quiz' &&
    summary.canAfford;

  const modalTitle = isShelfMode
    ? `${activeShelfZone?.icon ?? '🧺'} ${activeShelfZone?.name ?? '店内陳列棚'}`
    : '北通りコンビニ レジ';

  return (
    <div
      className="konbini-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={modalTitle}
      onPointerDown={stopProp}
      onTouchStart={stopTouch}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        className="konbini-modal-card"
        onPointerDown={stopProp}
        onTouchStart={stopTouch}
      >
        <header className="konbini-modal-header">
          <div className="konbini-modal-title-group">
            <span className="konbini-modal-badge">
              {isShelfMode ? 'SHELF' : 'REGISTER'}
            </span>
            <h2 className="konbini-modal-title">{modalTitle}</h2>
          </div>
          <div className="konbini-modal-header-actions">
            {!isShelfMode && onTogglePaymentPracticeMode && (
              <button
                type="button"
                className={`konbini-practice-toggle-btn${
                  paymentPracticeMode ? ' is-on' : ''
                }`}
                aria-pressed={paymentPracticeMode}
                onClick={() =>
                  onTogglePaymentPracticeMode(!paymentPracticeMode)
                }
              >
                🧮 けいさんモード: {paymentPracticeMode ? 'ON' : 'OFF'}
              </button>
            )}
            <button
              type="button"
              className="konbini-modal-close-btn"
              onClick={onClose}
              aria-label={`${modalTitle}を閉じる`}
            >
              閉じる
            </button>
          </div>
        </header>

        {/* 手持ち現金・カゴ合計・残り予定残金（赤系オーバー警告含む） */}
        <section className="konbini-summary-bar" aria-label="残金と買い物カゴ状況">
          <div className="konbini-summary-pill is-cash">
            <span className="konbini-summary-label">手持ち現金</span>
            <span className="konbini-summary-value">
              {formatYen(summary.walletBalance)}
            </span>
          </div>
          <div className="konbini-summary-pill is-basket">
            <span className="konbini-summary-label">
              🧺 カゴ合計（{summary.totalItemCount}点）
            </span>
            <span className="konbini-summary-value">
              {hideSummaryTotalForQuiz
                ? '？？？円'
                : formatYen(summary.totalYen)}
            </span>
          </div>
          <div
            className={`konbini-summary-pill ${
              isBudgetOver ? 'is-shortfall' : 'is-remaining'
            }`}
          >
            <span className="konbini-summary-label">
              {isBudgetOver ? '⚠️ 予算オーバー' : '購入後の残り予定'}
            </span>
            <span className="konbini-summary-value">
              {isBudgetOver
                ? `残金が ${formatYen(summary.shortfallYen)} 足りません`
                : hideSummaryTotalForQuiz
                  ? '計算してみよう！'
                  : formatYen(summary.remainingAfterYen)}
            </span>
          </div>
          {boostSecCeil > 0 && (
            <div className="konbini-summary-pill is-boost">
              <span className="konbini-summary-label">⚡ スピードUP</span>
              <span className="konbini-summary-value">残り {boostSecCeil}秒</span>
            </div>
          )}
        </section>

        {shop.lastMessage && (
          <div
            className={`konbini-feedback-banner is-${shop.lastMessageTone}`}
            role="status"
            aria-live="polite"
          >
            {shop.lastMessage}
          </div>
        )}

        {isShelfMode ? (
          <section className="konbini-shelf-pane" aria-label="陳列棚の商品一覧">
            {activeShelfZone && (
              <p className="konbini-shelf-subtitle">
                {activeShelfZone.description}（1品最大{KONBINI_BASKET_MAX_PER_ITEM}個・カゴ合計最大
                {KONBINI_BASKET_MAX_TOTAL_ITEMS}点）
              </p>
            )}
            <div className="konbini-item-grid is-shelf-grid">
              {shelfItems.map((item) => {
                const owned = shop.items[item.id] ?? 0;
                const inBasket = shop.basket[item.id] ?? 0;
                const canAddMore =
                  inBasket < KONBINI_BASKET_MAX_PER_ITEM &&
                  shop.basketTotalCount < KONBINI_BASKET_MAX_TOTAL_ITEMS &&
                  owned + inBasket < KONBINI_MAX_STACK_PER_ITEM;
                const wouldExceedBudget =
                  summary.remainingAfterYen - item.priceYen < 0;
                return (
                  <article
                    key={item.id}
                    className={`konbini-item-card${
                      inBasket > 0 ? ' is-in-basket' : ''
                    }`}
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
                      <div className="konbini-card-badges">
                        {inBasket > 0 && (
                          <span className="konbini-basket-qty-badge">
                            カゴ {inBasket}
                          </span>
                        )}
                        {owned > 0 && (
                          <span className="konbini-owned-badge">所持 {owned}</span>
                        )}
                      </div>
                    </div>
                    <p className="konbini-item-desc">{item.description}</p>
                    <div className="konbini-basket-stepper">
                      <button
                        type="button"
                        className="konbini-stepper-btn is-minus"
                        disabled={inBasket <= 0}
                        onClick={() => onRemoveFromBasket(item.id)}
                        aria-label={`${item.name}を棚に戻す`}
                      >
                        − 棚に戻す
                      </button>
                      <span
                        className="konbini-stepper-count"
                        aria-label={`カゴ内の${item.name}は${inBasket}個`}
                      >
                        {inBasket}個
                      </span>
                      <button
                        type="button"
                        className={`konbini-stepper-btn is-plus${
                          wouldExceedBudget ? ' is-over-budget' : ''
                        }`}
                        disabled={!canAddMore}
                        onClick={() => onAddToBasket(item.id)}
                        aria-label={`${item.name}をカゴに入れる`}
                      >
                        ＋ カゴに入れる
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
            <div className="konbini-shelf-guide">
              {shop.basketTotalCount > 0
                ? '🧺 選んだ商品はレジ（店員の前）へ持って行って会計しましょう（残金が足りない時は店内ATMも利用できます）'
                : '🧺 商品をカゴに入れてレジへ持って行くと購入できます'}
            </div>
          </section>
        ) : (
          <>
            <div className="konbini-tabs" role="tablist" aria-label="レジメニュー">
              <button
                type="button"
                role="tab"
                aria-selected={registerTab === 'checkout'}
                className={`konbini-tab${
                  registerTab === 'checkout' ? ' is-active is-buy' : ''
                }`}
                onClick={() => setRegisterTab('checkout')}
              >
                💴 レジ精算（{summary.totalItemCount}点）
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={registerTab === 'bag'}
                className={`konbini-tab${
                  registerTab === 'bag' ? ' is-active is-bag' : ''
                }`}
                onClick={() => setRegisterTab('bag')}
              >
                🎒 もちもの・使う（{shop.totalItemCount}）
              </button>
            </div>

            {registerTab === 'checkout' ? (
              renderCheckoutBody ? (
                renderCheckoutBody({
                  summary,
                  onRemoveFromBasket,
                  onCheckout,
                })
              ) : paymentPracticeMode ? (
                <PaymentPracticePanel
                  contextLabel="コンビニレジ"
                  items={practiceItems}
                  totalYen={summary.totalYen}
                  totalItemCount={summary.totalItemCount}
                  walletBalance={summary.walletBalance}
                  canAfford={summary.canAfford}
                  shortfallYen={summary.shortfallYen}
                  shortfallHelpText="店内のATMで引き出すか、カゴから商品を減らしてください。"
                  emptyMessage="店内の棚（冷蔵ケース・食品棚・ホットコーナー）から商品を選んでカゴに入れてレジへお持ちください。"
                  onRemoveItem={onRemoveFromBasket}
                  onCompleteCheckout={(payload) => {
                    if (onCheckoutWithPractice) {
                      onCheckoutWithPractice(payload);
                    } else {
                      onCheckout();
                    }
                  }}
                  onPlaySe={onPlayPracticeSe}
                  onChallengeKindChange={setActivePracticeKind}
                />
              ) : (
                <section
                  className="konbini-checkout-pane"
                  aria-label="レジ会計内容"
                >
                  {summary.lines.length === 0 ? (
                    <div className="konbini-bag-empty">
                      店内の棚（冷蔵ケース・食品棚・ホットコーナー）から商品を選んでカゴに入れてレジへお持ちください。
                    </div>
                  ) : (
                    <>
                      <div className="konbini-checkout-list">
                        {summary.lines.map((line) => (
                          <div
                            key={line.item.id}
                            className="konbini-checkout-row"
                          >
                            <div className="konbini-checkout-row-left">
                              <span
                                className="konbini-checkout-icon"
                                aria-hidden="true"
                              >
                                {line.item.icon}
                              </span>
                              <div>
                                <div className="konbini-checkout-name">
                                  {line.item.name}
                                </div>
                                <div className="konbini-checkout-unit">
                                  {formatYen(line.item.priceYen)} ×{' '}
                                  {line.quantity}個
                                </div>
                              </div>
                            </div>
                            <div className="konbini-checkout-row-right">
                              <span className="konbini-checkout-subtotal">
                                {formatYen(line.subtotalYen)}
                              </span>
                              <button
                                type="button"
                                className="konbini-checkout-return-btn"
                                onClick={() =>
                                  onRemoveFromBasket(line.item.id)
                                }
                                aria-label={`${line.item.name}を1つ棚に戻す`}
                              >
                                − 戻す
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>

                      {!summary.canAfford && (
                        <div
                          className="konbini-shortfall-notice"
                          role="alert"
                        >
                          お金が足りません（あと{' '}
                          <strong>{formatYen(summary.shortfallYen)}</strong>{' '}
                          不足）。店内のATMで引き出すか、カゴから商品を減らしてください。
                        </div>
                      )}

                      <div className="konbini-checkout-footer">
                        <div className="konbini-checkout-total-block">
                          <span className="konbini-checkout-total-label">
                            お会計合計（{summary.totalItemCount}点）
                          </span>
                          <span className="konbini-checkout-total-value">
                            {formatYen(summary.totalYen)}
                          </span>
                        </div>
                        <button
                          type="button"
                          className={`konbini-action-btn is-checkout${
                            !summary.canAfford ? ' is-insufficient' : ''
                          }`}
                          disabled={!summary.canAfford}
                          onClick={onCheckout}
                        >
                          {summary.canAfford
                            ? `💴 お会計する（${formatYen(summary.totalYen)}）`
                            : '残金不足のため購入できません'}
                        </button>
                      </div>
                    </>
                  )}
                </section>
              )
            ) : (
              <section className="konbini-bag-pane" aria-label="所持アイテム一覧">
                {ownedItems.length === 0 ? (
                  <div className="konbini-bag-empty">
                    まだ商品を持っていません。店内の棚からカゴに入れてレジでお会計してください。
                  </div>
                ) : (
                  <div className="konbini-item-grid">
                    {ownedItems.map((item) => {
                      const owned = shop.items[item.id] ?? 0;
                      return (
                        <article
                          key={item.id}
                          className="konbini-item-card is-owned"
                        >
                          <div className="konbini-item-head">
                            <span
                              className="konbini-item-icon"
                              aria-hidden="true"
                            >
                              {item.icon}
                            </span>
                            <div className="konbini-item-titles">
                              <div className="konbini-item-name">
                                {item.name}
                              </div>
                              <div className="konbini-item-count">
                                所持 {owned} 個
                              </div>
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
          </>
        )}
      </div>
    </div>
  );
}
