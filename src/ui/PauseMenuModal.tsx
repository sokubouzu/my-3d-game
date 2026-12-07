import { useEffect, useState } from 'react';

export interface PauseMenuModalProps {
  open: boolean;
  subModalOpen: boolean;
  onResume: () => void;
  onOpenSettings: () => void;
  onOpenGuide: () => void;
  onReturnToTitle: () => void;
}

type PauseItemId = 'resume' | 'settings' | 'guide' | 'title';

const PAUSE_ITEMS: readonly {
  id: PauseItemId;
  label: string;
  enLabel: string;
  isPrimary?: boolean;
  isSubtleDanger?: boolean;
}[] = [
  { id: 'resume', label: 'ゲームに戻る', enLabel: 'RESUME', isPrimary: true },
  { id: 'settings', label: '設定', enLabel: 'SETTINGS' },
  { id: 'guide', label: '操作ガイド', enLabel: 'HOW TO PLAY' },
  {
    id: 'title',
    label: 'タイトルへ戻る',
    enLabel: 'TITLE SCREEN',
    isSubtleDanger: true,
  },
];

/**
 * PHASE 5-UI1: プレイ中のポーズメニューモーダル（左上 MENU ボタン / Esc キー対応）。
 */
export function PauseMenuModal({
  open,
  subModalOpen,
  onResume,
  onOpenSettings,
  onOpenGuide,
  onReturnToTitle,
}: PauseMenuModalProps) {
  const [selectedIndex, setSelectedIndex] = useState(0);

  useEffect(() => {
    if (open) {
      setSelectedIndex(0);
    }
  }, [open]);

  const triggerItem = (id: PauseItemId) => {
    switch (id) {
      case 'resume':
        onResume();
        break;
      case 'settings':
        onOpenSettings();
        break;
      case 'guide':
        onOpenGuide();
        break;
      case 'title':
        onReturnToTitle();
        break;
    }
  };

  useEffect(() => {
    if (!open || subModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        e.preventDefault();
        onResume();
      } else if (e.code === 'ArrowUp' || e.code === 'KeyW') {
        e.preventDefault();
        setSelectedIndex(
          (prev) => (prev - 1 + PAUSE_ITEMS.length) % PAUSE_ITEMS.length,
        );
      } else if (e.code === 'ArrowDown' || e.code === 'KeyS') {
        e.preventDefault();
        setSelectedIndex((prev) => (prev + 1) % PAUSE_ITEMS.length);
      } else if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        const item = PAUSE_ITEMS[selectedIndex];
        if (item) {
          triggerItem(item.id);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, subModalOpen, selectedIndex, onResume]);

  if (!open) return null;

  return (
    <div
      className="ui1-modal-backdrop ui1-pause-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="ポーズメニュー"
      onPointerDown={(e) => e.stopPropagation()}
      onClick={onResume}
    >
      <div
        className="ui1-modal-card ui1-pause-card"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="ui1-pause-header">
          <div className="ui1-modal-kicker">PAUSED</div>
          <h2 className="ui1-modal-title">メニュー</h2>
        </div>

        <nav className="ui1-pause-menu" aria-label="ポーズメニュー項目">
          {PAUSE_ITEMS.map((item, idx) => {
            const isSelected = idx === selectedIndex;
            return (
              <button
                key={item.id}
                type="button"
                className={`ui1-title-menu-btn${item.isPrimary ? ' is-primary' : ''}${
                  item.isSubtleDanger ? ' is-return-title' : ''
                }${isSelected ? ' is-focused' : ''}`}
                onMouseEnter={() => setSelectedIndex(idx)}
                onFocus={() => setSelectedIndex(idx)}
                onClick={() => triggerItem(item.id)}
              >
                <span className="ui1-title-menu-ja">{item.label}</span>
                <span className="ui1-title-menu-en">{item.enLabel}</span>
              </button>
            );
          })}
        </nav>

        <div className="ui1-title-hint">Esc キーでゲームに戻る</div>
      </div>
    </div>
  );
}
