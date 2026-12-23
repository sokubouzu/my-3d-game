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
import { ISLAND_FERRY_FARE_YEN } from '../world/islandAreaConfig';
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
  heroVipFerryPass?: boolean;
  onTogglePaymentPracticeMode?: (enabled: boolean) => void;
  onSelectCourse: (courseId: BaysideCruiseCourseId) => void;
  onPurchaseDirect: (courseId: BaysideCruiseCourseId) => void;
  onPurchaseWithPractice: (
    payload: PaymentPracticeCompletionPayload,
    courseId: BaysideCruiseCourseId,
  ) => void;
  onIssueFreeIslandReturnTicket?: () => void;
  onPlayPracticeSe?: (kind: PaymentPracticeSeKind) => void;
  onClose: () => void;
}

/**
 * PHASE 6-BAYSIDE2 / 6-BAYSIDE-OCEAN1 / 6-ISLAND1a / 6-ISLAND3c:
 * 竹芝ふなつきば 3コース選択＆しおかぜじま帰還きっぷ売り場モーダル。
 * - 竹芝側：イルカ＆クジラ / やけい＆はなび / しおかぜじま ゆき（¥300・英雄VIPパス時は¥0）
 * - 島側：たけしば ゆき（¥300・英雄VIPパス時は¥0）＋ 所持金不足時の無料帰還きっぷ救済
 */
export function CruiseTicketModal({
  cruise,
  walletBalance,
  paymentPracticeMode,
  heroVipFerryPass = false,
  onTogglePaymentPracticeMode,
  onSelectCourse,
  onPurchaseDirect,
  onPurchaseWithPractice,
  onIssueFreeIslandReturnTicket,
  onPlayPracticeSe,
  onClose,
}: CruiseTicketModalProps) {
  const [activePracticeKind, setActivePracticeKind] =
    useState<PaymentPracticeChallengeKind | null>(null);
  const [purchaseCycle, setPurchaseCycle] = useState(0);

  const isIslandReturn = cruise.ticketModalContext === 'island_return';
  const selectedCourse = getTakeshibaCruiseCourseSpec(cruise.selectedCourseId);
  const safeWallet = Math.max(0, Math.floor(walletBalance));
  const isVipFreeTarget =
    heroVipFerryPass && (isIslandReturn || selectedCourse.id === 'island_ferry');
  const fareYen = isVipFreeTarget
    ? 0
    : isIslandReturn
      ? ISLAND_FERRY_FARE_YEN
      : selectedCourse.fareYen;
  const remainingAfterYen = safeWallet - fareYen;
  const shortfallYen = remainingAfterYen < 0 ? -remainingAfterYen : 0;
  const heldTargetCount = isIslandReturn
    ? cruise.islandReturnTickets
    : cruise.tickets;
  const isAtMaxStack = heldTargetCount >= TAKESHIBA_CRUISE_TICKET_MAX_STACK;
  const canAfford = shortfallYen === 0 && !isAtMaxStack;
  const showFreeIslandRescue =
    isIslandReturn &&
    !isVipFreeTarget &&
    shortfallYen > 0 &&
    cruise.islandReturnTickets === 0 &&
    Boolean(onIssueFreeIslandReturnTicket);

  const practiceItems: readonly PaymentPracticeLineItem[] = useMemo(
    () => [
      {
        id: isIslandReturn
          ? `island_return_ticket_${purchaseCycle}`
          : `takeshiba_cruise_${selectedCourse.id}_${purchaseCycle}`,
        name: isIslandReturn
          ? 'たけしば ゆき ふねのきっぷ'
          : `${selectedCourse.titleJa} チケット`,
        icon: isIslandReturn ? '🚢' : selectedCourse.icon,
        unitPriceYen: fareYen,
        quantity: 1,
        subtotalYen: fareYen,
      },
    ],
    [
      isIslandReturn,
      selectedCourse.id,
      selectedCourse.titleJa,
      selectedCourse.icon,
      fareYen,
      purchaseCycle,
    ],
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
    onPurchaseWithPractice(
      payload,
      isIslandReturn ? 'island_ferry' : selectedCourse.id,
    );
    setPurchaseCycle((prev) => prev + 1);
  };

  return (
    <div
      className="konbini-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={isIslandReturn ? 'しまの あんないじょ きっぷうりば' : 'ゆうらんせん チケットうりば'}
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
              {isIslandReturn
                ? 'SHIOKAZE ISLAND / しまの あんないじょ'
                : 'TOKYO BAY CRUISE / たけしば ふなつきば'}
            </div>
            <h2 className="konbini-modal-title">
              {isIslandReturn
                ? '🚢 たけしば ゆき ふねのきっぷ'
                : '⚓ ゆうらんせん・しま航路 を えらぼう！'}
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
              {isIslandReturn ? '🚢 かえりの きっぷ' : '⚓ もっている チケット'}
            </span>
            <strong className="konbini-wallet-value">
              {isIslandReturn
                ? `${cruise.islandReturnTickets} まい`
                : `🐬 ${cruise.wildlifeTickets} / 🎆 ${cruise.nightTickets} / 🏝️ ${cruise.islandFerryTickets}`}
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

        {/* 竹芝発：3コース選択カード */}
        {!isIslandReturn && (
          <div
            className="cruise-course-grid"
            role="radiogroup"
            aria-label="クルーズ コース選択"
          >
            {TAKESHIBA_CRUISE_COURSES.map((course) => {
              const isSelected = course.id === selectedCourse.id;
              const heldCount =
                course.id === 'night_fireworks'
                  ? cruise.nightTickets
                  : course.id === 'island_ferry'
                    ? cruise.islandFerryTickets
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
                      {heroVipFerryPass && course.id === 'island_ferry'
                        ? '👑 ¥0（英雄VIP）'
                        : formatYen(course.fareYen)}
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
                    <span className="cruise-course-reward">
                      {course.rewardHintJa}
                    </span>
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
        )}

        <div className="train-ticket-modal-body">
          {isAtMaxStack ? (
            <div className="train-ticket-direct-box">
              <div className="train-ticket-route-badge">
                {isIslandReturn
                  ? '🚢 たけしば ゆき ふねのきっぷ'
                  : `${selectedCourse.icon} ${selectedCourse.titleJa}`}
              </div>
              <div className="train-ticket-warn-note">
                チケットは さいだい {TAKESHIBA_CRUISE_TICKET_MAX_STACK} まい まで もっているよ！
                さんばし の さき で ふねに のろう！
              </div>
              <button
                type="button"
                className="train-ticket-close-action-btn"
                onClick={onClose}
              >
                ⛵ さんばし へ すすむ
              </button>
            </div>
          ) : isVipFreeTarget ? (
            <div className="train-ticket-direct-box cruise-vip-pass-box">
              <div className="train-ticket-fare-row">
                <div className="train-ticket-fare-name">
                  <span className="train-ticket-fare-icon" aria-hidden="true">
                    👑
                  </span>
                  <div>
                    <div className="train-ticket-fare-title">
                      {isIslandReturn
                        ? 'たけしば ゆき ふねのきっぷ（英雄VIPパス）'
                        : 'しおかぜじま ゆき ふねのきっぷ（英雄VIPパス）'}
                    </div>
                    <div className="train-ticket-fare-sub">
                      『蒼海の羅針盤』のとくてん で、竹芝 ⇄ しおかぜじま の ふなちん が えいえん に むりょう（¥0）だよ！
                    </div>
                  </div>
                </div>
                <div className="train-ticket-fare-price is-vip-free">¥0</div>
              </div>
              <button
                type="button"
                className="train-ticket-buy-btn is-vip-free"
                onClick={() =>
                  onPurchaseDirect(
                    isIslandReturn ? 'island_ferry' : selectedCourse.id,
                  )
                }
              >
                👑 英雄VIPパス（¥0・むりょう）で きっぷを うけとる
              </button>
            </div>
          ) : paymentPracticeMode ? (
            <>
              <PaymentPracticePanel
                key={`cruise_practice_${isIslandReturn ? 'island_ret' : selectedCourse.id}_${purchaseCycle}`}
                contextLabel={
                  isIslandReturn
                    ? 'しまの あんないじょ（たけしば ゆき）'
                    : `ふなつきば（${selectedCourse.shortTitleJa}）`
                }
                items={practiceItems}
                totalYen={fareYen}
                totalItemCount={1}
                walletBalance={safeWallet}
                canAfford={canAfford}
                shortfallYen={shortfallYen}
                shortfallHelpText={
                  isIslandReturn
                    ? 'おかねが たりないよ。したの「むりょう きっぷ」で たけしば へ かえれるよ！'
                    : 'おかねが たりないよ。もとのまち の コイン や コンビニ の ATM で おかねを よういしてから きてね！'
                }
                emptyMessage="かう チケットを えらんでね。"
                onCompleteCheckout={handlePracticeComplete}
                onPlaySe={onPlayPracticeSe}
                onChallengeKindChange={setActivePracticeKind}
              />
              {showFreeIslandRescue && onIssueFreeIslandReturnTicket && (
                <button
                  type="button"
                  className="train-ticket-buy-btn"
                  style={{ marginTop: 10 }}
                  onClick={onIssueFreeIslandReturnTicket}
                >
                  🆓 むりょう きっぷを もらう（たけしば ゆき）
                </button>
              )}
            </>
          ) : (
            <div className="train-ticket-direct-box">
              <div className="train-ticket-fare-row">
                <div className="train-ticket-fare-name">
                  <span className="train-ticket-fare-icon" aria-hidden="true">
                    {isIslandReturn ? '🚢' : selectedCourse.icon}
                  </span>
                  <div>
                    <div className="train-ticket-fare-title">
                      {isIslandReturn
                        ? 'たけしば ゆき ふねのきっぷ'
                        : selectedCourse.titleJa}
                    </div>
                    <div className="train-ticket-fare-sub">
                      {isIslandReturn
                        ? 'かったら さんばし の さき で ふねに のって たけしば へ かえろう！'
                        : selectedCourse.autoSwitchToNight
                          ? 'かったら さんばし で のろう！ しゅっこうじ に じどうで「よる」になるよ！'
                          : selectedCourse.id === 'island_ferry'
                            ? 'かったら さんばし の さき で しおかぜじま へ しゅっこう！'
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
                  {isIslandReturn
                    ? `⚠️ おかねが たりないよ（ひつよう ${formatYen(fareYen)} / もっている おかね ${formatYen(safeWallet)}）。したの「むりょう きっぷ」で たけしば へ かえれるよ！`
                    : `⚠️ おかねが たりないよ（ひつよう ${formatYen(fareYen)} / もっている おかね ${formatYen(safeWallet)}）。もとのまち にもどって コインをあつめたり、コンビニの ATM で おかねを おろしてきてね！`}
                </div>
              )}

              {showFreeIslandRescue && onIssueFreeIslandReturnTicket ? (
                <button
                  type="button"
                  className="train-ticket-buy-btn"
                  onClick={onIssueFreeIslandReturnTicket}
                >
                  🆓 むりょう きっぷを もらう（たけしば ゆき）
                </button>
              ) : (
                <button
                  type="button"
                  className="train-ticket-buy-btn"
                  disabled={!canAfford}
                  onClick={() =>
                    onPurchaseDirect(
                      isIslandReturn ? 'island_ferry' : selectedCourse.id,
                    )
                  }
                >
                  {isIslandReturn
                    ? `🚢 たけしば ゆき きっぷを かう（${formatYen(fareYen)}）`
                    : `${selectedCourse.icon} ${selectedCourse.shortTitleJa} チケットを かう（${formatYen(fareYen)}）`}
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
