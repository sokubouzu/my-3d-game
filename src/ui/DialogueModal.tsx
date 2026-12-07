import { useEffect, useState } from 'react';
import type { NpcDialogueStatusSnapshot } from '../data/npcDialogues';

export interface DialogueModalProps {
  dialogue: NpcDialogueStatusSnapshot;
  onAdvance: () => void;
  onSelectChoice: (choiceIndex: number) => void;
  onClose: () => void;
}

/**
 * PHASE 5-NPC3a: iPad 横画面最適化ダークグラス日本語会話ウィンドウ。
 * - 画面下部にコンパクト配置し、上部の街並みとNPCの顔がしっかり見える視界を確保。
 * - タッチ（ページ送り・選択肢タップ・会話を終える）とキーボード（↑↓/WS + Enter/Space + Esc）両対応。
 */
export function DialogueModal({
  dialogue,
  onAdvance,
  onSelectChoice,
  onClose,
}: DialogueModalProps) {
  const [focusedChoiceIndex, setFocusedChoiceIndex] = useState(0);
  const hasChoices = dialogue.choices.length > 0;

  useEffect(() => {
    setFocusedChoiceIndex(0);
  }, [dialogue.active, dialogue.pageIndex, dialogue.text, dialogue.choices.length]);

  useEffect(() => {
    if (!dialogue.active) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (e.code === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
        return;
      }
      if (hasChoices) {
        if (e.code === 'ArrowUp' || e.code === 'KeyW') {
          e.preventDefault();
          e.stopPropagation();
          setFocusedChoiceIndex((prev) =>
            (prev - 1 + dialogue.choices.length) % dialogue.choices.length,
          );
          return;
        }
        if (e.code === 'ArrowDown' || e.code === 'KeyS') {
          e.preventDefault();
          e.stopPropagation();
          setFocusedChoiceIndex((prev) => (prev + 1) % dialogue.choices.length);
          return;
        }
        if (e.code === 'Enter' || e.code === 'Space') {
          e.preventDefault();
          e.stopPropagation();
          onSelectChoice(focusedChoiceIndex);
          return;
        }
      } else if (
        e.code === 'Enter' ||
        e.code === 'Space' ||
        e.code === 'KeyE' ||
        e.code === 'KeyF'
      ) {
        e.preventDefault();
        e.stopPropagation();
        onAdvance();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [
    dialogue.active,
    dialogue.choices.length,
    focusedChoiceIndex,
    hasChoices,
    onAdvance,
    onClose,
    onSelectChoice,
  ]);

  if (!dialogue.active) {
    return null;
  }

  const isImportant = dialogue.activeNpcKind === 'important';

  return (
    <div
      className="npc-dialogue-overlay"
      role="dialog"
      aria-modal="true"
      aria-label={`${dialogue.speakerName}との会話`}
      onPointerDown={(e) => {
        e.stopPropagation();
      }}
      onClick={(e) => {
        e.stopPropagation();
        if (!hasChoices) {
          onAdvance();
        }
      }}
    >
      <div
        className={`npc-dialogue-box${isImportant ? ' is-important' : ''}`}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          e.stopPropagation();
          if (!hasChoices) {
            onAdvance();
          }
        }}
      >
        <div className="npc-dialogue-header">
          <div className="npc-dialogue-speaker-group">
            <span
              className={`npc-dialogue-speaker-name${
                isImportant ? ' is-important' : ''
              }`}
            >
              {dialogue.speakerName}
            </span>
            {dialogue.speakerSubtitle && (
              <span
                className={`npc-dialogue-speaker-sub${
                  isImportant ? ' is-important' : ''
                }`}
              >
                {dialogue.speakerSubtitle}
              </span>
            )}
            {isImportant && dialogue.trustLevelLabel && (
              <span
                className="npc-dialogue-trust-pill"
                aria-label={`信頼度 ${dialogue.trustLevelLabel}`}
              >
                🤝 {dialogue.trustLevelLabel}
              </span>
            )}
            {dialogue.areaLabel && (
              <span className="npc-dialogue-area-pill">
                {dialogue.areaLabel}
              </span>
            )}
          </div>

          <div className="npc-dialogue-header-right">
            {dialogue.totalPages > 1 && (
              <span className="npc-dialogue-page-count" aria-label="ページ">
                {dialogue.pageIndex + 1} / {dialogue.totalPages}
              </span>
            )}
            <button
              type="button"
              className="npc-dialogue-close-btn"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                onClose();
              }}
              aria-label="会話を終える"
            >
              会話を終える
            </button>
          </div>
        </div>

        <p className="npc-dialogue-text">{dialogue.text}</p>

        {hasChoices ? (
          <div
            className="npc-dialogue-choices"
            role="listbox"
            aria-label="返答の選択肢"
          >
            {dialogue.choices.map((choice, idx) => {
              const isFocused = idx === focusedChoiceIndex;
              return (
                <button
                  key={choice.id}
                  type="button"
                  role="option"
                  aria-selected={isFocused}
                  className={`npc-dialogue-choice-btn${
                    isFocused ? ' is-focused' : ''
                  }`}
                  onPointerEnter={() => setFocusedChoiceIndex(idx)}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectChoice(idx);
                  }}
                >
                  <span className="npc-dialogue-choice-bullet" aria-hidden="true">
                    {isFocused ? '▶' : '•'}
                  </span>
                  <span className="npc-dialogue-choice-label">
                    {choice.label}
                  </span>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="npc-dialogue-footer">
            <span className="npc-dialogue-next-hint">
              {dialogue.isLastPage
                ? 'タップ / Enter で会話を終える'
                : 'タップ / Enter で次へ ▶'}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
