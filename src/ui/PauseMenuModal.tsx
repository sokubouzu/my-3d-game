import { useEffect, useState } from 'react';
import type { BuddyStatusSnapshot } from '../engine/buddyLogic';
import { VR_ACCESS_MODE_LABELS, type VrAccessMode } from '../vr/vrTypes';

export interface PauseMenuModalProps {
  open: boolean;
  subModalOpen: boolean;
  buddy: BuddyStatusSnapshot;
  onToggleBuddyEnabled: (enabled: boolean) => void;
  vrAccessMode?: VrAccessMode;
  onOpenVrGuardianSettings?: () => void;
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
 * PHASE 5-UI1 / PHASE 6-BUDDY1 / PHASE 7-ZF1: プレイ中のポーズメニューモーダル（左上 MENU ボタン / Esc キー対応）。
 */
export function PauseMenuModal({
  open,
  subModalOpen,
  buddy,
  onToggleBuddyEnabled,
  vrAccessMode = 'family',
  onOpenVrGuardianSettings,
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

  const vrModeInfo = VR_ACCESS_MODE_LABELS[vrAccessMode];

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

        {/* PHASE 6-BUDDY1: あいぼう カッチョ 同行切替＆なかよし度ステータス */}
        <section
          className="buddy-menu-panel"
          aria-label="あいぼう カッチョ 設定"
        >
          <div className="buddy-menu-top">
            <div className="buddy-menu-identity">
              <span className="buddy-menu-dot" aria-hidden="true" />
              <div>
                <div className="buddy-menu-name">あいぼう カッチョ</div>
                <div className="buddy-menu-title">
                  Lv.{buddy.bondLevel} {buddy.bondTitle}
                </div>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={buddy.enabled}
              className={`buddy-menu-toggle-btn${buddy.enabled ? ' is-on' : ''}`}
              onClick={() => onToggleBuddyEnabled(!buddy.enabled)}
            >
              {buddy.enabled ? '同行 ON' : '同行 OFF'}
            </button>
          </div>
          <div className="buddy-menu-stats">
            <span>❤️ なかよし度: Lv.{buddy.bondLevel} ({buddy.bondPoints}pt)</span>
            <span>✋ なでた回数: {buddy.petCount}かい</span>
          </div>
        </section>

        {/* PHASE 7-ZF1: ZERO FRONTIER VR 利用制限・保護者設定（ポーズMENUからも切替可能） */}
        {onOpenVrGuardianSettings && (
          <section
            className="buddy-menu-panel"
            aria-label="ZERO FRONTIER 利用制限設定"
            style={{
              marginTop: 8,
              borderColor: 'rgba(34, 211, 238, 0.35)',
              background: 'rgba(8, 28, 48, 0.58)',
            }}
          >
            <div className="buddy-menu-top">
              <div className="buddy-menu-identity">
                <span
                  aria-hidden="true"
                  style={{
                    width: 10,
                    height: 10,
                    borderRadius: '50%',
                    background:
                      vrAccessMode === 'action'
                        ? '#22d3ee'
                        : vrAccessMode === 'family'
                          ? '#34d399'
                          : '#94a3b8',
                    boxShadow: '0 0 8px rgba(34, 211, 238, 0.7)',
                    flexShrink: 0,
                  }}
                />
                <div>
                  <div className="buddy-menu-name">ZERO FRONTIER (VR)</div>
                  <div className="buddy-menu-title">
                    げんざい: {vrModeInfo.ja} モード
                  </div>
                </div>
              </div>
              <button
                type="button"
                className="buddy-menu-toggle-btn is-on"
                style={{
                  background: 'rgba(8, 145, 178, 0.85)',
                  borderColor: 'rgba(103, 232, 249, 0.65)',
                }}
                onClick={() => {
                  onOpenVrGuardianSettings();
                }}
              >
                🔒 ほごしゃ せってい
              </button>
            </div>
          </section>
        )}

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
