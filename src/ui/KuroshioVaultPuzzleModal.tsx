import { useEffect, useRef, useState } from 'react';
import {
  KUROSHIO_FRAGMENT_CATALOG,
  KUROSHIO_VAULT_PUZZLE_HINTS,
  evaluateKuroshioVaultPuzzle,
  findKuroshioFragmentById,
  type KuroshioFragmentId,
  type KuroshioVaultPuzzleEvalResult,
} from '../gameplay/kuroshioMysteryLogic';

export interface KuroshioVaultPuzzleModalProps {
  open: boolean;
  onPlaySe: (kind: 'tap' | 'wrong' | 'solve') => void;
  onSolved: () => void;
  onClose: () => void;
}

const SLOT_LABELS: readonly string[] = [
  '1ばんめ（さいしょ）',
  '2ばんめ',
  '3ばんめ',
  '4ばんめ（さいご）',
];

/**
 * PHASE 6-ISLAND3c: 海賊の入り江奥・時系列推理 4スロット式石碑ダイヤルパズル。
 * - 4つの紋章を「150年前の出来事が起きた正しい順番」へ並べて開錠する。
 * - 「4つの だんぺん を よみかえす」ミニ参照欄と 3段階折りたたみヒント付き。
 * - 不正解時は正しい場所にある個数（0〜4）だけを教えて即再挑戦可能（ペナルティなし）。
 */
export function KuroshioVaultPuzzleModal({
  open,
  onPlaySe,
  onSolved,
  onClose,
}: KuroshioVaultPuzzleModalProps) {
  const [slots, setSlots] = useState<Array<KuroshioFragmentId | null>>([
    null,
    null,
    null,
    null,
  ]);
  const [focusedFragId, setFocusedFragId] = useState<KuroshioFragmentId | null>(null);
  const [showFragmentsRef, setShowFragmentsRef] = useState(false);
  const [revealedHintLevel, setRevealedHintLevel] = useState<0 | 1 | 2 | 3>(0);
  const [feedback, setFeedback] = useState<KuroshioVaultPuzzleEvalResult | null>(null);
  const [wrongShakeTick, setWrongShakeTick] = useState(0);
  const [solvingLitCount, setSolvingLitCount] = useState(0);
  const timersRef = useRef<number[]>([]);

  const clearTimers = () => {
    for (let i = 0; i < timersRef.current.length; i += 1) {
      window.clearTimeout(timersRef.current[i]);
    }
    timersRef.current = [];
  };

  useEffect(() => {
    if (!open) {
      clearTimers();
      return;
    }
    setSlots([null, null, null, null]);
    setFocusedFragId(null);
    setShowFragmentsRef(false);
    setRevealedHintLevel(0);
    setFeedback(null);
    setWrongShakeTick(0);
    setSolvingLitCount(0);
    return () => clearTimers();
  }, [open]);

  if (!open) return null;

  const isSolving = solvingLitCount > 0;
  const allFilled = slots.every((s) => s !== null);

  const handleSelectToken = (fragId: KuroshioFragmentId) => {
    if (isSolving) return;
    setFocusedFragId(fragId);
    const existingIdx = slots.indexOf(fragId);
    if (existingIdx >= 0) {
      const next = [...slots];
      next[existingIdx] = null;
      setSlots(next);
      setFeedback(null);
      onPlaySe('tap');
      return;
    }
    const emptyIdx = slots.indexOf(null);
    if (emptyIdx < 0) return;
    const next = [...slots];
    next[emptyIdx] = fragId;
    setSlots(next);
    setFeedback(null);
    onPlaySe('tap');
  };

  const handleTapSlot = (idx: number) => {
    if (isSolving) return;
    const cur = slots[idx];
    if (!cur) return;
    setFocusedFragId(cur);
    const next = [...slots];
    next[idx] = null;
    setSlots(next);
    setFeedback(null);
    onPlaySe('tap');
  };

  const handleResetSlots = () => {
    if (isSolving) return;
    setSlots([null, null, null, null]);
    setFeedback(null);
    onPlaySe('tap');
  };

  const handleSubmit = () => {
    if (isSolving) return;
    const res = evaluateKuroshioVaultPuzzle(slots);
    setFeedback(res);
    if (!res.solved) {
      setWrongShakeTick((t) => t + 1);
      onPlaySe('wrong');
      return;
    }
    // 正解：4つの紋章が順番に黄金に光ってから開錠シネマティックへ！
    onPlaySe('solve');
    setSolvingLitCount(1);
    timersRef.current.push(
      window.setTimeout(() => setSolvingLitCount(2), 180),
      window.setTimeout(() => setSolvingLitCount(3), 360),
      window.setTimeout(() => setSolvingLitCount(4), 540),
      window.setTimeout(() => {
        onSolved();
      }, 980),
    );
  };

  const focusedFrag = focusedFragId ? findKuroshioFragmentById(focusedFragId) : null;

  return (
    <div
      className="kuroshio-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="くろしお の ふういん せきひ パズル"
      onPointerDown={(e) => {
        if (!isSolving && e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        key={`puzzle_${wrongShakeTick}`}
        className={`kuroshio-puzzle-modal${
          feedback && !feedback.solved && wrongShakeTick > 0 ? ' is-shake' : ''
        }${isSolving ? ' is-solving' : ''}`}
      >
        <div className="kuroshio-puzzle-header">
          <div>
            <div className="kuroshio-puzzle-badge">⚓ さいしゅうまく：ふういん かいじょう パズル</div>
            <h2 className="kuroshio-puzzle-title">
              150ねんまえ の「ただしい じゅんばん」へ ならべよう！
            </h2>
            <p className="kuroshio-puzzle-lead">
              みつけた じゅんばん ではなく、<strong>じっさい に できごと が おきた じゅんばん</strong>（1ばんめ → 4ばんめ）に 4つ の もんしょう を セットしてね！
            </p>
          </div>
          <button
            type="button"
            className="kuroshio-close-btn"
            disabled={isSolving}
            onClick={onClose}
            aria-label="とじる"
          >
            とじる
          </button>
        </div>

        {/* 4スロット式石碑ダイヤル */}
        <div className="kuroshio-puzzle-slots" aria-label="じゅんばん の わく">
          {slots.map((fragId, idx) => {
            const frag = fragId ? findKuroshioFragmentById(fragId) : null;
            const isLitGold = solvingLitCount > idx;
            return (
              <div key={idx} className="kuroshio-puzzle-slot-wrap">
                <button
                  type="button"
                  className={`kuroshio-puzzle-slot${frag ? ' is-filled' : ''}${
                    isLitGold ? ' is-gold-lit' : ''
                  }`}
                  disabled={isSolving}
                  onClick={() => handleTapSlot(idx)}
                  aria-label={`${SLOT_LABELS[idx]} ${frag ? frag.shortName : 'あき'}`}
                >
                  <span className="kuroshio-puzzle-slot-label">{SLOT_LABELS[idx]}</span>
                  <span className="kuroshio-puzzle-slot-icon" aria-hidden="true">
                    {frag ? frag.icon : '◇'}
                  </span>
                  <span className="kuroshio-puzzle-slot-name">
                    {frag ? frag.shortName : 'タップで セット'}
                  </span>
                </button>
                {idx < 3 && (
                  <span className="kuroshio-puzzle-arrow" aria-hidden="true">
                    →
                  </span>
                )}
              </div>
            );
          })}
        </div>

        {/* 紋章トレイ（発見順に表示 → 時系列を推理させる） */}
        <div className="kuroshio-puzzle-tray-heading">
          もんしょう を タップして わく に セットしよう（もういちど おすと もどるよ）
        </div>
        <div className="kuroshio-puzzle-tray">
          {KUROSHIO_FRAGMENT_CATALOG.map((frag) => {
            const slotIdx = slots.indexOf(frag.id);
            const isPlaced = slotIdx >= 0;
            return (
              <button
                key={frag.id}
                type="button"
                className={`kuroshio-puzzle-token${isPlaced ? ' is-placed' : ''}`}
                disabled={isSolving}
                onClick={() => handleSelectToken(frag.id)}
              >
                <span className="kuroshio-puzzle-token-icon" aria-hidden="true">
                  {frag.icon}
                </span>
                <span className="kuroshio-puzzle-token-name">{frag.shortName}</span>
                <span className="kuroshio-puzzle-token-state">
                  {isPlaced ? `${slotIdx + 1}ばんめ に セットちゅう` : 'えらぶ'}
                </span>
              </button>
            );
          })}
        </div>

        {/* 選択中紋章のクイック要約 */}
        {focusedFrag && (
          <div className="kuroshio-puzzle-focus-card">
            <strong>
              {focusedFrag.icon} {focusedFrag.shortName}：
            </strong>
            <span>{focusedFrag.summary}</span>
          </div>
        )}

        {/* フィードバックバナー */}
        {feedback && (
          <div
            className={`kuroshio-puzzle-feedback${
              feedback.solved ? ' is-solved' : ' is-wrong'
            }`}
            role="status"
            aria-live="polite"
          >
            <div className="kuroshio-puzzle-feedback-title">{feedback.feedbackTitle}</div>
            <div className="kuroshio-puzzle-feedback-msg">{feedback.feedbackMessage}</div>
          </div>
        )}

        {/* 判定ボタン */}
        <div className="kuroshio-puzzle-actions">
          <button
            type="button"
            className="kuroshio-puzzle-reset-btn"
            disabled={isSolving}
            onClick={handleResetSlots}
          >
            🔄 やりなおす
          </button>
          <button
            type="button"
            className="kuroshio-puzzle-submit-btn"
            disabled={isSolving || !allFilled}
            onClick={handleSubmit}
          >
            {isSolving ? '✨ ふういん かいじょうちゅう…' : '🔓 この じゅんばん で ひらく！'}
          </button>
        </div>

        {/* 補助欄：4つのだんぺん読み返し＋3段階折りたたみヒント */}
        <div className="kuroshio-puzzle-helpers">
          <div className="kuroshio-puzzle-helper-tabs">
            <button
              type="button"
              className={`kuroshio-puzzle-helper-btn${showFragmentsRef ? ' is-open' : ''}`}
              onClick={() => setShowFragmentsRef((v) => !v)}
            >
              📖 4つの だんぺん を よみかえす {showFragmentsRef ? '▲' : '▼'}
            </button>
            <button
              type="button"
              className={`kuroshio-puzzle-helper-btn${revealedHintLevel > 0 ? ' is-open' : ''}`}
              onClick={() =>
                setRevealedHintLevel((prev) =>
                  prev >= 3 ? 0 : ((prev + 1) as 1 | 2 | 3),
                )
              }
            >
              💡{' '}
              {revealedHintLevel === 0
                ? 'ヒント 1 を ひらく'
                : revealedHintLevel < 3
                  ? `ヒント ${revealedHintLevel + 1} を ひらく（${revealedHintLevel}/3）`
                  : 'ヒント を とじる'}
            </button>
          </div>

          {showFragmentsRef && (
            <div className="kuroshio-puzzle-ref-grid">
              {KUROSHIO_FRAGMENT_CATALOG.map((frag) => (
                <div key={frag.id} className="kuroshio-puzzle-ref-card">
                  <div className="kuroshio-puzzle-ref-title">
                    {frag.icon} {frag.shortName}
                  </div>
                  <p className="kuroshio-puzzle-ref-text">{frag.inscription}</p>
                </div>
              ))}
            </div>
          )}

          {revealedHintLevel > 0 && (
            <div className="kuroshio-puzzle-hints-box">
              {KUROSHIO_VAULT_PUZZLE_HINTS.slice(0, revealedHintLevel).map((h, i) => (
                <div key={i} className="kuroshio-puzzle-hint-line">
                  <strong>ヒント{i + 1}：</strong>
                  <span>{h}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
