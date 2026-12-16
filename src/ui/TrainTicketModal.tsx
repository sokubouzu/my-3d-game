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
    ? '竹芝エリアゆき 片道きっぷ'
    : '中央駅ゆき 片道きっぷ';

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
      aria-label={`${transit.currentStationName} 券売機`}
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
              🎫 {transit.currentStationName} 自動券売機
            </h2>
          </div>
          <button
            type="button"
            className="konbini-modal-close"
            onClick={onClose}
            aria-label="券売機を閉じる"
          >
            ✕
          </button>
        </div>

        {/* 所持金・切符所持数・けいさんモードトグル */}
        <div className="konbini-wallet-bar">
          <div className="konbini-wallet-pill">
            <span className="konbini-wallet-label">手持ち現金</span>
            <strong className="konbini-wallet-value">
              {formatYen(safeWallet)}
            </strong>
          </div>
          <div className="konbini-wallet-pill">
            <span className="konbini-wallet-label">
              {isCity ? '竹芝ゆき切符' : '中央駅ゆき切符'}
            </span>
            <strong className="konbini-wallet-value">
              {transit.currentDirectionTickets} 枚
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
                🚃 {transit.currentStationName} → {transit.destinationAreaLabel}
              </div>
              <div className="train-ticket-warn-note">
                きっぷは最大 {TRAIN_TICKET_MAX_STACK} 枚まで所持しています。
                ホームの電車ドア（乗車口）へお進みください。
              </div>
              <button
                type="button"
                className="train-ticket-close-action-btn"
                onClick={onClose}
              >
                ホームへ戻る
              </button>
            </div>
          ) : paymentPracticeMode ? (
            <>
              <PaymentPracticePanel
                key={`train_practice_${transit.activeArea}_${purchaseCycle}`}
                contextLabel="駅の券売機"
                items={practiceItems}
                totalYen={fareYen}
                totalItemCount={1}
                walletBalance={safeWallet}
                canAfford={canAfford}
                shortfallYen={shortfallYen}
                shortfallHelpText={
                  isCity
                    ? '所持金が不足しています。街のコインやミッション、コンビニATMで現金を用意してください。'
                    : '所持金が不足しています。下の「無料帰還パス」で元の街へ戻ることができます。'
                }
                emptyMessage="購入するきっぷを選んでください。"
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
                  🆓 無料帰還パスを発行する（中央駅ゆき）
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
                      片道乗車券（ホームの電車ドアから乗車できます）
                    </div>
                  </div>
                </div>
                <div className="train-ticket-fare-price">
                  {hideFareInSummary ? '¥???' : formatYen(fareYen)}
                </div>
              </div>

              <div className="train-ticket-balance-summary">
                <span>購入後の残り所持金</span>
                <strong
                  className={shortfallYen > 0 ? 'is-shortfall' : 'is-ok'}
                >
                  {shortfallYen > 0
                    ? `あと ${formatYen(shortfallYen)} 不足`
                    : formatYen(remainingAfterYen)}
                </strong>
              </div>

              {shortfallYen > 0 && (
                <div className="train-ticket-warn-note">
                  ⚠️ 残高不足のため購入できません（必要額 {formatYen(fareYen)} /
                  所持金 {formatYen(safeWallet)}）。
                  {isCity
                    ? 'コイン収集・ミッション・コンビニATMで現金を用意してください。'
                    : '帰還用の無料パスを発行して中央駅へ戻ることができます。'}
                </div>
              )}

              {showEmergencyReturnPass && onIssueFreeReturnPass ? (
                <button
                  type="button"
                  className="train-ticket-buy-btn"
                  onClick={onIssueFreeReturnPass}
                >
                  🆓 無料帰還パスを発行する（中央駅ゆき）
                </button>
              ) : (
                <button
                  type="button"
                  className="train-ticket-buy-btn"
                  disabled={!canAfford}
                  onClick={onPurchaseDirect}
                >
                  🎫 きっぷを購入する（{formatYen(fareYen)}）
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
