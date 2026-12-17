import {
  useMemo,
  useState,
  type PointerEvent as ReactPointerEvent,
  type TouchEvent as ReactTouchEvent,
} from 'react';
import {
  TRAIN_TICKET_MAX_STACK,
  formatYen,
  type TrainTransitStatusSnapshot,
} from '../gameplay';
import {
  PaymentPracticePanel,
  type PaymentPracticeChallengeKind,
  type PaymentPracticeCompletionPayload,
  type PaymentPracticeLineItem,
  type PaymentPracticeSeKind,
} from './paymentPractice';

export interface TrainTicketModalProps {
  transit: TrainTransitStatusSnapshot;
  walletBalance: number;
  paymentPracticeMode: boolean;
  onTogglePaymentPracticeMode?: (enabled: boolean) => void;
  onPurchaseDirect: () => void;
  onPurchaseWithPractice: (payload: PaymentPracticeCompletionPayload) => void;
  onIssueFreeReturnPass?: () => void;
  onPlayPracticeSe?: (kind: PaymentPracticeSeKind) => void;
  onClose: () => void;
}

/**
 * PHASE 6-TRAIN1a: 駅の自動券売機モーダル。
 * - PHASE 5-KONBINI3b の再利用可能モジュール `PaymentPracticePanel` をそのまま再利用。
 * - 「けいさんモード」ON時はお金の計算練習パネル経由で購入＆正解ボーナス獲得、
 *   OFF時はワンタップ購入で即発券できる。
 */
export function TrainTicketModal({
  transit,
  walletBalance,
  paymentPracticeMode,
  onTogglePaymentPracticeMode,
  onPurchaseDirect,
  onPurchaseWithPractice,
  onIssueFreeReturnPass,
  onPlayPracticeSe,
  onClose,
}: TrainTicketModalProps) {
  const [activePracticeKind, setActivePracticeKind] =
    useState<PaymentPracticeChallengeKind | null>(null);
  // けいさんモードで連続購入できるよう購入成功回数をキーに含めてパネルをリセット
  const [purchaseCycle, setPurchaseCycle] = useState(0);

  const safeWallet = Math.max(0, Math.floor(walletBalance));
  const fareYen = transit.ticketFareYen;
  const remainingAfterYen = safeWallet - fareYen;
  const shortfallYen = remainingAfterYen < 0 ? -remainingAfterYen : 0;
  const isAtMaxStack = transit.currentDirectionTickets >= TRAIN_TICKET_MAX_STACK;
  const canAfford = shortfallYen === 0 && !isAtMaxStack;

  const isCity = transit.activeArea === 'city';
  const showEmergencyReturnPass =
    !isCity &&
    shortfallYen > 0 &&
    transit.toCityTickets === 0 &&
    Boolean(onIssueFreeReturnPass);
  const ticketName = isCity
    ? 'たけしば いき きっぷ（竹芝エリア）'
    : 'もとのまち いき きっぷ（中央駅）';

  const practiceItems: readonly PaymentPracticeLineItem[] = useMemo(
    () => [
      {
        id: `${isCity ? 'ticket_takeshiba' : 'ticket_city'}_${purchaseCycle}`,
        name: ticketName,
        icon: '🎫',
        unitPriceYen: fareYen,
        quantity: 1,
        subtotalYen: fareYen,
      },
    ],
    [isCity, ticketName, fareYen, purchaseCycle],
  );

  if (!transit.ticketModalOpen) return null;

  const stopProp = (e: ReactPointerEvent<HTMLElement>) => {
    e.stopPropagation();
  };
  const stopTouch = (e: ReactTouchEvent<HTMLElement>) => {
    e.stopPropagation();
  };

  const hideFareInSummary =
    paymentPracticeMode && activePracticeKind === 'total_quiz' && canAfford;

  const handlePracticeComplete = (payload: PaymentPracticeCompletionPayload) => {
    onPurchaseWithPractice(payload);
    setPurchaseCycle((prev) => prev + 1);
  };

  return (
    <div
      className="konbini-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`${transit.currentStationName} きっぷうりば`}
      onPointerDown={stopProp}
      onTouchStart={stopTouch}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        className="konbini-modal-card train-ticket-modal-card"
        onPointerDown={stopProp}
        onTouchStart={stopTouch}
      >
        <div className="konbini-modal-header">
          <div>
            <div className="konbini-modal-kicker">
              TICKET MACHINE / {transit.currentStationName}
            </div>
            <h2 className="konbini-modal-title">
              🎫 ① きっぷうりば（{transit.currentTicketLabel}）
            </h2>
          </div>
          <button
            type="button"
            className="konbini-modal-close"
            onClick={onClose}
            aria-label="きっぷうりばをとじる"
          >
            ✕
          </button>
        </div>

        {/* 所持金・切符所持数・けいさんモードトグル */}
        <div className="konbini-wallet-bar">
          <div className="konbini-wallet-pill">
            <span className="konbini-wallet-label">もっている おかね</span>
            <strong className="konbini-wallet-value">
              {formatYen(safeWallet)}
            </strong>
          </div>
          <div className="konbini-wallet-pill">
            <span className="konbini-wallet-label">
              🎫 {transit.currentTicketLabel}
            </span>
            <strong className="konbini-wallet-value">
              {transit.currentDirectionTickets} まい
            </strong>
          </div>
          {onTogglePaymentPracticeMode && (
            <button
              type="button"
              className={`konbini-practice-toggle-btn${
                paymentPracticeMode ? ' is-on' : ''
              }`}
              aria-pressed={paymentPracticeMode}
              onClick={() => onTogglePaymentPracticeMode(!paymentPracticeMode)}
            >
              🧮 けいさんモード：{paymentPracticeMode ? 'ON' : 'OFF'}
            </button>
          )}
        </div>

        <div className="train-ticket-modal-body">
          {isAtMaxStack ? (
            <div className="train-ticket-direct-box">
              <div className="train-ticket-route-badge">
                🚃 {transit.currentStationName} ➔ {transit.destinationAreaLabel}
              </div>
              <div className="train-ticket-warn-note">
                きっぷは さいだい {TRAIN_TICKET_MAX_STACK} まい まで もっているよ！
                ② かいさつぐち を とおって でんしゃに のろう！
              </div>
              <button
                type="button"
                className="train-ticket-close-action-btn"
                onClick={onClose}
              >
                ② かいさつぐち へ すすむ
              </button>
            </div>
          ) : paymentPracticeMode ? (
            <>
              <PaymentPracticePanel
                key={`train_practice_${transit.activeArea}_${purchaseCycle}`}
                contextLabel="えきの きっぷうりば"
                items={practiceItems}
                totalYen={fareYen}
                totalItemCount={1}
                walletBalance={safeWallet}
                canAfford={canAfford}
                shortfallYen={shortfallYen}
                shortfallHelpText={
                  isCity
                    ? 'おかねが たりないよ。まちの コインや コンビニの ATM で おかねを よういしてね！'
                    : 'おかねが たりないよ。したの「むりょう きっぷ」で もとのまち へ かえれるよ！'
                }
                emptyMessage="かう きっぷを えらんでね。"
                onCompleteCheckout={handlePracticeComplete}
                onPlaySe={onPlayPracticeSe}
                onChallengeKindChange={setActivePracticeKind}
              />
              {showEmergencyReturnPass && onIssueFreeReturnPass && (
                <button
                  type="button"
                  className="train-ticket-buy-btn"
                  style={{ marginTop: 10 }}
                  onClick={onIssueFreeReturnPass}
                >
                  🆓 むりょう きっぷを もらう（もとのまち いき）
                </button>
              )}
            </>
          ) : (
            <div className="train-ticket-direct-box">
              <div className="train-ticket-route-badge">
                🚃 {transit.currentStationName} ➔ {transit.destinationAreaLabel}
              </div>
              <div className="train-ticket-fare-row">
                <div className="train-ticket-fare-name">
                  <span className="train-ticket-fare-icon" aria-hidden="true">
                    🎫
                  </span>
                  <div>
                    <div className="train-ticket-fare-title">{ticketName}</div>
                    <div className="train-ticket-fare-sub">
                      かったら ② かいさつぐち を とおって ③ でんしゃに のろう！
                    </div>
                  </div>
                </div>
                <div className="train-ticket-fare-price">
                  {hideFareInSummary ? '¥???' : formatYen(fareYen)}
                </div>
              </div>

              <div className="train-ticket-balance-summary">
                <span>かったあとの のこり おかね</span>
                <strong
                  className={shortfallYen > 0 ? 'is-shortfall' : 'is-ok'}
                >
                  {shortfallYen > 0
                    ? `あと ${formatYen(shortfallYen)} たりないよ`
                    : formatYen(remainingAfterYen)}
                </strong>
              </div>

              {shortfallYen > 0 && (
                <div className="train-ticket-warn-note">
                  ⚠️ おかねが たりないよ（ひつよう {formatYen(fareYen)} /
                  もっている おかね {formatYen(safeWallet)}）。
                  {isCity
                    ? 'コインをあつめたり、コンビニの ATM で おかねを おろしてね！'
                    : 'したの むりょうきっぷ で いつでも もとのまち へ かえれるよ！'}
                </div>
              )}

              {showEmergencyReturnPass && onIssueFreeReturnPass ? (
                <button
                  type="button"
                  className="train-ticket-buy-btn"
                  onClick={onIssueFreeReturnPass}
                >
                  🆓 むりょう きっぷを もらう（もとのまち いき）
                </button>
              ) : (
                <button
                  type="button"
                  className="train-ticket-buy-btn"
                  disabled={!canAfford}
                  onClick={onPurchaseDirect}
                >
                  🎫 {transit.currentTicketLabel} を かう（{formatYen(fareYen)}）
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
