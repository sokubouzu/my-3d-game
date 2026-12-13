import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type TouchEvent as ReactTouchEvent,
} from 'react';
import {
  JAPANESE_MONEY_SPECS,
  MAX_PAYMENT_TRAY_PIECES,
  countSelectedMoneyByDenomination,
  evaluatePaymentPracticeAnswer,
  formatPracticeYen,
  generatePaymentPracticeProblem,
  sumSelectedMoney,
  type JapaneseMoneyDenomination,
  type PaymentPracticeAnswerInputStyle,
  type PaymentPracticeChallengeKind,
  type PaymentPracticeCompletionPayload,
  type PaymentPracticeEvaluation,
  type PaymentPracticeLineItem,
  type PaymentPracticeModePreference,
} from './paymentPracticeLogic';

export type PaymentPracticeSeKind = 'tap' | 'correct' | 'hint';

export interface PaymentPracticePanelProps {
  /** 利用シーン見出し（例: 'コンビニレジ' / '駅の券売機'） */
  contextLabel?: string;
  /** 支払い対象の商品・きっぷ明細 */
  items: readonly PaymentPracticeLineItem[];
  /** 合計金額（円） */
  totalYen: number;
  /** 合計点数 */
  totalItemCount: number;
  /** 現在の手持ち現金（円） */
  walletBalance: number;
  /** 支払い可能か（残高が足りているか） */
  canAfford: boolean;
  /** 残高不足額（足りている場合は 0） */
  shortfallYen: number;
  /** 残高不足時に表示する案内文 */
  shortfallHelpText?: string;
  /** 空のときに表示する案内文 */
  emptyMessage?: string;
  /** 明細から1点戻す操作（券売機など不要な場合は省略可） */
  onRemoveItem?: (itemId: string) => void;
  /** 計算正解後の会計確定コールバック（1会計につき最大1回のみ呼ばれる） */
  onCompleteCheckout: (payload: PaymentPracticeCompletionPayload) => void;
  /** 単発効果音コールバック（任意） */
  onPlaySe?: (kind: PaymentPracticeSeKind) => void;
  /** 出題種別が変わった際の通知（親UIで合計表示を隠す等の連携用・任意） */
  onChallengeKindChange?: (kind: PaymentPracticeChallengeKind | null) => void;
}

const MODE_OPTIONS: readonly {
  readonly id: PaymentPracticeModePreference;
  readonly label: string;
}[] = [
  { id: 'random', label: '🎲 おまかせ' },
  { id: 'total_quiz', label: '➕ ごうけい' },
  { id: 'change_quiz', label: '💰 おつり' },
  { id: 'coin_pay', label: '🪙 おかねで払う' },
];

const KEYPAD_DIGITS: readonly string[] = [
  '7',
  '8',
  '9',
  '4',
  '5',
  '6',
  '1',
  '2',
  '3',
];

/**
 * PHASE 5-KONBINI3b: コンビニレジ・将来の駅券売機で共通利用できる
 * 「お金の計算練習モード」独立 UI パネル。
 * - iPad Air M1 Safari 横画面・タッチ操作（ボタン 44px 以上）最適化。
 * - ポインタ／タッチ伝播を遮断し、背面の仮想スティック・視点スワイプとの競合を防止。
 */
export function PaymentPracticePanel({
  contextLabel = 'レジ',
  items,
  totalYen,
  totalItemCount,
  canAfford,
  shortfallYen,
  shortfallHelpText = '店内のATMで引き出すか、カゴから商品を減らしてください。',
  emptyMessage = '商品を選んでからお会計してください。',
  onRemoveItem,
  onCompleteCheckout,
  onPlaySe,
  onChallengeKindChange,
}: PaymentPracticePanelProps) {
  const [modePref, setModePref] =
    useState<PaymentPracticeModePreference>('random');
  const [inputStyle, setInputStyle] =
    useState<PaymentPracticeAnswerInputStyle>('choices');
  const [problemSeed, setProblemSeed] = useState(0);

  // 回答・再挑戦状態
  const [attempts, setAttempts] = useState(0);
  const [lastEval, setLastEval] = useState<PaymentPracticeEvaluation | null>(
    null,
  );
  const [wrongChoiceSet, setWrongChoiceSet] = useState<ReadonlySet<number>>(
    () => new Set(),
  );
  const [keypadText, setKeypadText] = useState('');
  const [moneyTray, setMoneyTray] = useState<JapaneseMoneyDenomination[]>([]);
  const [checkoutSubmitted, setCheckoutSubmitted] = useState(false);

  // 二重送信防止の同期ガード
  const submittedRef = useRef(false);

  // カゴ構成の署名（商品追加・削除時に問題を綺麗にリセットする）
  const cartSignature = useMemo(() => {
    if (items.length === 0 || totalYen <= 0) return 'empty';
    return `${totalYen}:${items.map((it) => `${it.id}x${it.quantity}`).join(',')}`;
  }, [items, totalYen]);

  const problem = useMemo(() => {
    if (items.length === 0 || totalYen <= 0) return null;
    // problemSeed / cartSignature / modePref が変わるたびに新しい問題を1問生成
    void problemSeed;
    void cartSignature;
    return generatePaymentPracticeProblem(totalYen, modePref);
  }, [items.length, totalYen, modePref, problemSeed, cartSignature]);

  // 問題切替時に回答状態を初期化
  useEffect(() => {
    setAttempts(0);
    setLastEval(null);
    setWrongChoiceSet(new Set());
    setKeypadText('');
    setMoneyTray([]);
    setCheckoutSubmitted(false);
    submittedRef.current = false;
  }, [problem]);

  // 現在の出題種別を親へ通知（合計クイズ中の合計隠し等に利用）
  useEffect(() => {
    onChallengeKindChange?.(problem ? problem.kind : null);
  }, [problem, onChallengeKindChange]);

  useEffect(() => {
    return () => {
      onChallengeKindChange?.(null);
    };
  }, [onChallengeKindChange]);

  const stopPointer = (e: ReactPointerEvent<HTMLElement>) => {
    e.stopPropagation();
  };
  const stopTouch = (e: ReactTouchEvent<HTMLElement>) => {
    e.stopPropagation();
  };

  if (items.length === 0 || totalYen <= 0 || !problem) {
    return (
      <section
        className="pay-practice-pane"
        aria-label={`${contextLabel} 計算練習モード`}
        onPointerDown={stopPointer}
        onTouchStart={stopTouch}
      >
        <div className="konbini-bag-empty">{emptyMessage}</div>
      </section>
    );
  }

  const isSolved = lastEval?.correct === true;
  const traySumYen = sumSelectedMoney(moneyTray);
  const trayCounts = countSelectedMoneyByDenomination(moneyTray);
  const trayDiffYen = traySumYen - problem.totalYen;

  const submitAnswerYen = (answerYen: number, fromChoice?: number) => {
    if (isSolved || !canAfford) return;
    const nextAttempt = attempts + 1;
    const result = evaluatePaymentPracticeAnswer(
      problem,
      answerYen,
      nextAttempt,
    );
    setAttempts(nextAttempt);
    setLastEval(result);

    if (result.correct) {
      onPlaySe?.('correct');
    } else {
      onPlaySe?.('hint');
      if (typeof fromChoice === 'number') {
        setWrongChoiceSet((prev) => {
          const next = new Set(prev);
          next.add(fromChoice);
          return next;
        });
      }
    }
  };

  const handleKeypadDigit = (digit: string) => {
    if (isSolved || !canAfford) return;
    onPlaySe?.('tap');
    setKeypadText((prev) => {
      if (prev.length >= 6) return prev;
      if (prev === '0') return digit;
      return prev + digit;
    });
  };

  const handleKeypadBackspace = () => {
    if (isSolved || !canAfford) return;
    onPlaySe?.('tap');
    setKeypadText((prev) => prev.slice(0, -1));
  };

  const handleKeypadClear = () => {
    if (isSolved || !canAfford) return;
    onPlaySe?.('tap');
    setKeypadText('');
  };

  const handleKeypadSubmit = () => {
    if (isSolved || !canAfford || keypadText.length === 0) return;
    const parsed = Number.parseInt(keypadText, 10);
    if (!Number.isFinite(parsed) || parsed < 0) return;
    submitAnswerYen(parsed);
  };

  const handleAddMoney = (denom: JapaneseMoneyDenomination) => {
    if (isSolved || !canAfford) return;
    if (moneyTray.length >= MAX_PAYMENT_TRAY_PIECES) {
      onPlaySe?.('hint');
      return;
    }
    onPlaySe?.('tap');
    setMoneyTray((prev) => [...prev, denom]);
    // 入力し直したら前回のヒントを自然にクリア
    if (lastEval && !lastEval.correct) {
      setLastEval(null);
    }
  };

  const handleUndoMoney = () => {
    if (isSolved || moneyTray.length === 0) return;
    onPlaySe?.('tap');
    setMoneyTray((prev) => prev.slice(0, -1));
    if (lastEval && !lastEval.correct) {
      setLastEval(null);
    }
  };

  const handleClearMoney = () => {
    if (isSolved || moneyTray.length === 0) return;
    onPlaySe?.('tap');
    setMoneyTray([]);
    if (lastEval && !lastEval.correct) {
      setLastEval(null);
    }
  };

  const handleSubmitCoinPay = () => {
    if (isSolved || !canAfford) return;
    submitAnswerYen(traySumYen);
  };

  const handleFinalizeCheckout = () => {
    if (!isSolved || !canAfford || submittedRef.current || checkoutSubmitted) {
      return;
    }
    submittedRef.current = true;
    setCheckoutSubmitted(true);
    onCompleteCheckout({
      challengeKind: problem.kind,
      totalYen: problem.totalYen,
      tenderYen: problem.tenderYen,
      bonusYen: problem.bonusYen,
      attempts: Math.max(1, attempts),
    });
  };

  const handleSelectMode = (nextMode: PaymentPracticeModePreference) => {
    onPlaySe?.('tap');
    setModePref(nextMode);
    setProblemSeed((s) => s + 1);
  };

  return (
    <section
      className="pay-practice-pane"
      aria-label={`${contextLabel} お金の計算練習`}
      onPointerDown={stopPointer}
      onTouchStart={stopTouch}
    >
      {/* 出題形式セレクタ */}
      <div className="pay-practice-toolbar">
        <div
          className="pay-practice-mode-pills"
          role="radiogroup"
          aria-label="出題形式を選ぶ"
        >
          {MODE_OPTIONS.map((opt) => {
            const active = modePref === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                role="radio"
                aria-checked={active}
                className={`pay-practice-mode-pill${active ? ' is-active' : ''}`}
                onClick={() => handleSelectMode(opt.id)}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        {problem.kind !== 'coin_pay' && !isSolved && (
          <div
            className="pay-practice-input-toggle"
            role="group"
            aria-label="回答方法の切り替え"
          >
            <button
              type="button"
              className={`pay-practice-input-btn${
                inputStyle === 'choices' ? ' is-active' : ''
              }`}
              onClick={() => {
                onPlaySe?.('tap');
                setInputStyle('choices');
              }}
            >
              4たく
            </button>
            <button
              type="button"
              className={`pay-practice-input-btn${
                inputStyle === 'keypad' ? ' is-active' : ''
              }`}
              onClick={() => {
                onPlaySe?.('tap');
                setInputStyle('keypad');
              }}
            >
              テンキー
            </button>
          </div>
        )}
      </div>

      {/* 商品明細（コンパクト表示・合計クイズ時は合計を隠す） */}
      <div className="pay-practice-receipt" aria-label="お買い上げ明細">
        <div className="pay-practice-receipt-list">
          {items.map((line) => (
            <div key={line.id} className="pay-practice-receipt-row">
              <div className="pay-practice-receipt-left">
                {line.icon && (
                  <span
                    className="pay-practice-receipt-icon"
                    aria-hidden="true"
                  >
                    {line.icon}
                  </span>
                )}
                <span className="pay-practice-receipt-name">{line.name}</span>
                <span className="pay-practice-receipt-unit">
                  {formatPracticeYen(line.unitPriceYen)} × {line.quantity}
                </span>
              </div>
              <div className="pay-practice-receipt-right">
                <span className="pay-practice-receipt-sub">
                  {formatPracticeYen(line.subtotalYen)}
                </span>
                {onRemoveItem && !isSolved && (
                  <button
                    type="button"
                    className="pay-practice-remove-btn"
                    onClick={() => onRemoveItem(line.id)}
                    aria-label={`${line.name}を1つ戻す`}
                  >
                    − 戻す
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
        <div className="pay-practice-receipt-footer">
          <span>
            合計（{totalItemCount}点）:{' '}
            <strong>
              {problem.kind === 'total_quiz' && !isSolved
                ? '？？？円'
                : formatPracticeYen(totalYen)}
            </strong>
          </span>
          <span className="pay-practice-bonus-chip">
            🌟 せいかいボーナス +{formatPracticeYen(problem.bonusYen)}
          </span>
        </div>
      </div>

      {!canAfford ? (
        <div className="konbini-shortfall-notice" role="alert">
          お金が足りません（あと{' '}
          <strong>{formatPracticeYen(shortfallYen)}</strong> 不足）。
          {shortfallHelpText}
        </div>
      ) : isSolved && lastEval ? (
        /* 正解お祝い＆お会計確定カード */
        <div className="pay-practice-celebration" role="status" aria-live="polite">
          <div className="pay-practice-celebration-title">
            {lastEval.celebrationTitle}
          </div>
          <div className="pay-practice-celebration-sub">
            {lastEval.celebrationSub}
          </div>
          <button
            type="button"
            className="pay-practice-complete-btn"
            disabled={checkoutSubmitted}
            onClick={handleFinalizeCheckout}
          >
            {checkoutSubmitted
              ? 'お会計を処理しています…'
              : `💴 ボーナス（+${formatPracticeYen(problem.bonusYen)}）をもらってお会計完了！`}
          </button>
        </div>
      ) : (
        /* 出題＆回答エリア */
        <div className="pay-practice-challenge-box">
          <div className="pay-practice-question-head">
            <div className="pay-practice-question-title">
              {problem.promptTitle}
            </div>
            <div className="pay-practice-question-sub">
              {problem.promptSubtitle}
            </div>
          </div>

          {lastEval && !lastEval.correct && (
            <div
              className="pay-practice-hint-banner"
              role="status"
              aria-live="polite"
            >
              💡 {lastEval.hintMessage}
            </div>
          )}

          {problem.kind === 'coin_pay' ? (
            /* ② お金（硬貨・お札）を選んで支払う体験 */
            <div className="pay-practice-coin-area">
              <div className="pay-practice-tray-status">
                <div className="pay-practice-tray-amount">
                  <span className="pay-practice-tray-label">だした お金</span>
                  <strong className="pay-practice-tray-value">
                    {formatPracticeYen(traySumYen)}
                  </strong>
                </div>
                <div
                  className={`pay-practice-tray-diff${
                    trayDiffYen === 0
                      ? ' is-exact'
                      : trayDiffYen > 0
                        ? ' is-over'
                        : ' is-under'
                  }`}
                >
                  {trayDiffYen === 0
                    ? '✨ ぴったり！'
                    : trayDiffYen < 0
                      ? `あと ${formatPracticeYen(-trayDiffYen)}`
                      : `${formatPracticeYen(trayDiffYen)} おおすぎ`}
                </div>
              </div>

              <div
                className="pay-practice-money-grid"
                role="group"
                aria-label="硬貨とお札を選ぶ"
              >
                {JAPANESE_MONEY_SPECS.map((spec) => {
                  const count = trayCounts[spec.value];
                  return (
                    <button
                      key={spec.value}
                      type="button"
                      className={`pay-practice-money-btn ${spec.cssClass}`}
                      onClick={() => handleAddMoney(spec.value)}
                      aria-label={`${spec.label}を追加（現在${count}枚）`}
                    >
                      <span className="pay-practice-money-face">
                        {spec.shortLabel}
                      </span>
                      {count > 0 && (
                        <span className="pay-practice-money-count">
                          ×{count}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              <div className="pay-practice-coin-actions">
                <button
                  type="button"
                  className="pay-practice-util-btn"
                  disabled={moneyTray.length === 0}
                  onClick={handleUndoMoney}
                >
                  ↩ 1枚戻す
                </button>
                <button
                  type="button"
                  className="pay-practice-util-btn"
                  disabled={moneyTray.length === 0}
                  onClick={handleClearMoney}
                >
                  🔄 やり直し
                </button>
                <button
                  type="button"
                  className={`pay-practice-submit-btn${
                    trayDiffYen === 0 ? ' is-ready' : ''
                  }`}
                  disabled={moneyTray.length === 0}
                  onClick={handleSubmitCoinPay}
                >
                  💴 これで払う！
                </button>
              </div>
            </div>
          ) : inputStyle === 'choices' ? (
            /* ①-a わかりやすい 4択ボタン */
            <div
              className="pay-practice-choices-grid"
              role="group"
              aria-label="4択からこたえを選ぶ"
            >
              {problem.choices.map((choiceYen) => {
                const triedWrong = wrongChoiceSet.has(choiceYen);
                return (
                  <button
                    key={choiceYen}
                    type="button"
                    className={`pay-practice-choice-btn${
                      triedWrong ? ' is-tried-wrong' : ''
                    }`}
                    onClick={() => submitAnswerYen(choiceYen, choiceYen)}
                  >
                    {formatPracticeYen(choiceYen)}
                  </button>
                );
              })}
            </div>
          ) : (
            /* ①-b 大きなテンキー入力 */
            <div className="pay-practice-keypad-wrap">
              <div className="pay-practice-keypad-display" aria-live="polite">
                <span className="pay-practice-keypad-prefix">こたえ</span>
                <strong className="pay-practice-keypad-value">
                  {keypadText.length > 0
                    ? `${Number.parseInt(keypadText, 10).toLocaleString('en-US')}円`
                    : '数字をタップ'}
                </strong>
              </div>
              <div
                className="pay-practice-keypad-grid"
                role="group"
                aria-label="テンキー"
              >
                {KEYPAD_DIGITS.map((d) => (
                  <button
                    key={d}
                    type="button"
                    className="pay-practice-key-btn"
                    onClick={() => handleKeypadDigit(d)}
                  >
                    {d}
                  </button>
                ))}
                <button
                  type="button"
                  className="pay-practice-key-btn is-util"
                  onClick={handleKeypadClear}
                >
                  C
                </button>
                <button
                  type="button"
                  className="pay-practice-key-btn"
                  onClick={() => handleKeypadDigit('0')}
                >
                  0
                </button>
                <button
                  type="button"
                  className="pay-practice-key-btn is-util"
                  onClick={handleKeypadBackspace}
                  aria-label="1文字消す"
                >
                  ⌫
                </button>
              </div>
              <button
                type="button"
                className="pay-practice-submit-btn is-ready"
                disabled={keypadText.length === 0}
                onClick={handleKeypadSubmit}
              >
                ✅ こたえあわせ！
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
