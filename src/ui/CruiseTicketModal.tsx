import {
  useMemo,
  useState,
  type PointerEvent as ReactPointerEvent,
  type TouchEvent as ReactTouchEvent,
} from 'react';
import {
  formatYen,
  type BaysideCruiseStatusSnapshot,
} from '../gameplay';
import { TAKESHIBA_CRUISE_TICKET_MAX_STACK } from '../world/takeshibaBaysideConfig';
import {
  PaymentPracticePanel,
  type PaymentPracticeChallengeKind,
  type PaymentPracticeCompletionPayload,
  type PaymentPracticeLineItem,
  type PaymentPracticeSeKind,
} from './paymentPractice';

export interface CruiseTicketModalProps {
  cruise: BaysideCruiseStatusSnapshot;
  walletBalance: number;
  paymentPracticeMode: boolean;
  onTogglePaymentPracticeMode?: (enabled: boolean) => void;
  onPurchaseDirect: () => void;
  onPurchaseWithPractice: (payload: PaymentPracticeCompletionPayload) => void;
  onPlayPracticeSe?: (kind: PaymentPracticeSeKind) => void;
  onClose: () => void;
}

/**
 * PHASE 6-BAYSIDE2: 竹芝ふなつきば 遊覧船 乗船券売所モーダル。
 * - 再利用可能な計算練習モジュール `PaymentPracticePanel` をそのまま連携。
 * - 「けいさんモード」ON ならお金計算練習経由で購入＋正解ボーナス獲得、
 *   OFF ならワンタップ購入、残高不足時は理由を優しく案内する。
 */
export function CruiseTicketModal({
  cruise,
  walletBalance,
  paymentPracticeMode,
  onTogglePaymentPracticeMode,
  onPurchaseDirect,
  onPurchaseWithPractice,
  onPlayPracticeSe,
  onClose,
}: CruiseTicketModalProps) {
  const [activePracticeKind, setActivePracticeKind] =
    useState<PaymentPracticeChallengeKind | null>(null);
  const [purchaseCycle, setPurchaseCycle] = useState(0);

  const safeWallet = Math.max(0, Math.floor(walletBalance));
  const fareYen = cruise.ticketFareYen;
  const remainingAfterYen = safeWallet - fareYen;
  const shortfallYen = remainingAfterYen < 0 ? -remainingAfterYen : 0;
  const isAtMaxStack = cruise.tickets >= TAKESHIBA_CRUISE_TICKET_MAX_STACK;
  const canAfford = shortfallYen === 0 && !isAtMaxStack;

  const practiceItems: readonly PaymentPracticeLineItem[] = useMemo(
    () => [
      {
        id: `takeshiba_cruise_ticket_${purchaseCycle}`,
        name: 'とうきょうわん ゆうらんせん チケット',
        icon: '⚓',
        unitPriceYen: fareYen,
        quantity: 1,
        subtotalYen: fareYen,
      },
    ],
    [fareYen, purchaseCycle],
  );

  if (!cruise.ticketModalOpen) return null;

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
      aria-label="ゆうらんせん チケットうりば"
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
              TOKYO BAY CRUISE / たけしば ふなつきば
            </div>
            <h2 className="konbini-modal-title">
              ⚓ ゆうらんせん のりば（チケットうりば）
            </h2>
          </div>
          <button
            type="button"
            className="konbini-modal-close"
            onClick={onClose}
            aria-label="チケットうりばをとじる"
          >
            ✕
          </button>
        </div>

        {/* 所持金・チケット所持数・けいさんモードトグル */}
        <div className="konbini-wallet-bar">
          <div className="konbini-wallet-pill">
            <span className="konbini-wallet-label">もっている おかね</span>
            <strong className="konbini-wallet-value">
              {formatYen(safeWallet)}
            </strong>
          </div>
          <div className="konbini-wallet-pill">
            <span className="konbini-wallet-label">
              ⚓ ゆうらんせん チケット
            </span>
            <strong className="konbini-wallet-value">
              {cruise.tickets} まい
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
                ⛵ たけしば みなと ➔ とうきょうわん ぐるっと クルーズ
              </div>
              <div className="train-ticket-warn-note">
                チケットは さいだい {TAKESHIBA_CRUISE_TICKET_MAX_STACK} まい まで もっているよ！
                さんばし の さき で かいぞくせん に のろう！
              </div>
              <button
                type="button"
                className="train-ticket-close-action-btn"
                onClick={onClose}
              >
                ⛵ ふね の のりば へ すすむ
              </button>
            </div>
          ) : paymentPracticeMode ? (
            <PaymentPracticePanel
              key={`cruise_practice_${purchaseCycle}`}
              contextLabel="ふなつきば チケットうりば"
              items={practiceItems}
              totalYen={fareYen}
              totalItemCount={1}
              walletBalance={safeWallet}
              canAfford={canAfford}
              shortfallYen={shortfallYen}
              shortfallHelpText="おかねが たりないよ。もとのまち の コイン や コンビニ の ATM で おかねを よういしてから きてね！"
              emptyMessage="かう チケットを えらんでね。"
              onCompleteCheckout={handlePracticeComplete}
              onPlaySe={onPlayPracticeSe}
              onChallengeKindChange={setActivePracticeKind}
            />
          ) : (
            <div className="train-ticket-direct-box">
              <div className="train-ticket-route-badge">
                ⛵ たけしば みなと ➔ とうきょうわん ぐるっと クルーズ（約50びょう）
              </div>
              <div className="train-ticket-fare-row">
                <div className="train-ticket-fare-name">
                  <span className="train-ticket-fare-icon" aria-hidden="true">
                    ⚓
                  </span>
                  <div>
                    <div className="train-ticket-fare-title">
                      とうきょうわん ゆうらんせん チケット
                    </div>
                    <div className="train-ticket-fare-sub">
                      かったら さんばし の さき で かいぞくせん に のれるよ！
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
                  もとのまち にもどって コインをあつめたり、コンビニの ATM で おかねを おろしてきてね！
                </div>
              )}

              <button
                type="button"
                className="train-ticket-buy-btn"
                disabled={!canAfford}
                onClick={onPurchaseDirect}
              >
                ⚓ ゆうらんせん チケットを かう（{formatYen(fareYen)}）
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
