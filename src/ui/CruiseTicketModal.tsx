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
import {
  TAKESHIBA_CRUISE_COURSES,
  TAKESHIBA_CRUISE_TICKET_MAX_STACK,
  getTakeshibaCruiseCourseSpec,
  type BaysideCruiseCourseId,
} from '../world/takeshibaBaysideConfig';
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
  onSelectCourse: (courseId: BaysideCruiseCourseId) => void;
  onPurchaseDirect: (courseId: BaysideCruiseCourseId) => void;
  onPurchaseWithPractice: (
    payload: PaymentPracticeCompletionPayload,
    courseId: BaysideCruiseCourseId,
  ) => void;
  onPlayPracticeSe?: (kind: PaymentPracticeSeKind) => void;
  onClose: () => void;
}

/**
 * PHASE 6-BAYSIDE2 / 6-BAYSIDE-OCEAN1: 竹芝ふなつきば 遊覧船 2大クルーズコース選択＆乗船券売所モーダル。
 * - 「イルカ・クジラ ウォッチングびん（¥300）」「とうきょうわん やけい＆はなび クルーズ（¥300）」の2コース選択対応。
 * - 再利用可能な計算練習モジュール `PaymentPracticePanel` と完全連携。
 */
export function CruiseTicketModal({
  cruise,
  walletBalance,
  paymentPracticeMode,
  onTogglePaymentPracticeMode,
  onSelectCourse,
  onPurchaseDirect,
  onPurchaseWithPractice,
  onPlayPracticeSe,
  onClose,
}: CruiseTicketModalProps) {
  const [activePracticeKind, setActivePracticeKind] =
    useState<PaymentPracticeChallengeKind | null>(null);
  const [purchaseCycle, setPurchaseCycle] = useState(0);

  const selectedCourse = getTakeshibaCruiseCourseSpec(cruise.selectedCourseId);
  const safeWallet = Math.max(0, Math.floor(walletBalance));
  const fareYen = selectedCourse.fareYen;
  const remainingAfterYen = safeWallet - fareYen;
  const shortfallYen = remainingAfterYen < 0 ? -remainingAfterYen : 0;
  const isAtMaxStack = cruise.tickets >= TAKESHIBA_CRUISE_TICKET_MAX_STACK;
  const canAfford = shortfallYen === 0 && !isAtMaxStack;

  const practiceItems: readonly PaymentPracticeLineItem[] = useMemo(
    () => [
      {
        id: `takeshiba_cruise_${selectedCourse.id}_${purchaseCycle}`,
        name: `${selectedCourse.titleJa} チケット`,
        icon: selectedCourse.icon,
        unitPriceYen: fareYen,
        quantity: 1,
        subtotalYen: fareYen,
      },
    ],
    [selectedCourse.id, selectedCourse.titleJa, selectedCourse.icon, fareYen, purchaseCycle],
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
    onPurchaseWithPractice(payload, selectedCourse.id);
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
        className="konbini-modal-card train-ticket-modal-card cruise-ticket-modal-card"
        onPointerDown={stopProp}
        onTouchStart={stopTouch}
      >
        <div className="konbini-modal-header">
          <div>
            <div className="konbini-modal-kicker">
              TOKYO BAY CRUISE / たけしば ふなつきば
            </div>
            <h2 className="konbini-modal-title">
              ⚓ ゆうらんせん コースを えらぼう！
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

        {/* 所持金・コース別チケット所持数・けいさんモードトグル */}
        <div className="konbini-wallet-bar">
          <div className="konbini-wallet-pill">
            <span className="konbini-wallet-label">もっている おかね</span>
            <strong className="konbini-wallet-value">
              {formatYen(safeWallet)}
            </strong>
          </div>
          <div className="konbini-wallet-pill">
            <span className="konbini-wallet-label">
              ⚓ もっている チケット
            </span>
            <strong className="konbini-wallet-value">
              🐬 {cruise.wildlifeTickets} / 🎆 {cruise.nightTickets}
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

        {/* 2大クルーズコース選択カード（子どもでも直感的に選べるひらがなUI） */}
        <div className="cruise-course-grid" role="radiogroup" aria-label="クルーズ コース選択">
          {TAKESHIBA_CRUISE_COURSES.map((course) => {
            const isSelected = course.id === selectedCourse.id;
            const heldCount =
              course.id === 'night_fireworks'
                ? cruise.nightTickets
                : cruise.wildlifeTickets;
            return (
              <button
                key={course.id}
                type="button"
                role="radio"
                aria-checked={isSelected}
                className={`cruise-course-card is-${course.id}${
                  isSelected ? ' is-selected' : ''
                }`}
                onClick={() => onSelectCourse(course.id)}
              >
                <div className="cruise-course-card-top">
                  <span className="cruise-course-badge">{course.badgeJa}</span>
                  <span className="cruise-course-price">
                    {formatYen(course.fareYen)}
                  </span>
                </div>
                <div className="cruise-course-title">
                  <span className="cruise-course-icon" aria-hidden="true">
                    {course.icon}
                  </span>
                  <span>{course.titleJa}</span>
                </div>
                <p className="cruise-course-desc">{course.descriptionJa}</p>
                <div className="cruise-course-footer">
                  <span className="cruise-course-reward">{course.rewardHintJa}</span>
                  {heldCount > 0 && (
                    <span className="cruise-course-held">
                      しょじ {heldCount}まい
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>

        <div className="train-ticket-modal-body">
          {isAtMaxStack ? (
            <div className="train-ticket-direct-box">
              <div className="train-ticket-route-badge">
                {selectedCourse.icon} {selectedCourse.titleJa}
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
              key={`cruise_practice_${selectedCourse.id}_${purchaseCycle}`}
              contextLabel={`ふなつきば（${selectedCourse.shortTitleJa}）`}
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
              <div className="train-ticket-fare-row">
                <div className="train-ticket-fare-name">
                  <span className="train-ticket-fare-icon" aria-hidden="true">
                    {selectedCourse.icon}
                  </span>
                  <div>
                    <div className="train-ticket-fare-title">
                      {selectedCourse.titleJa}
                    </div>
                    <div className="train-ticket-fare-sub">
                      {selectedCourse.autoSwitchToNight
                        ? 'かったら さんばし で のろう！ しゅっこうじ に じどうで「よる」になるよ！'
                        : 'かったら さんばし の さき で かいぞくせん に のれるよ！'}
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
                onClick={() => onPurchaseDirect(selectedCourse.id)}
              >
                {selectedCourse.icon} {selectedCourse.shortTitleJa} チケットを かう（
                {formatYen(fareYen)}）
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
