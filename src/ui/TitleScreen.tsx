import { useEffect, useMemo, useState } from 'react';
import { formatYen } from '../gameplay';
import type { TitleSaveSummary } from '../systems/titleState';

export interface TitleScreenProps {
  saveSummary: TitleSaveSummary;
  hasActiveSession: boolean;
  subModalOpen: boolean;
  onContinue: () => void;
  onNewGame: () => void;
  onOpenSettings: () => void;
  onOpenGuide: () => void;
}

type TitleMenuItemId = 'continue' | 'new_game' | 'settings' | 'guide';

interface TitleMenuItem {
  id: TitleMenuItemId;
  label: string;
  enLabel: string;
  isPrimary?: boolean;
}

/**
 * PHASE 5-UI1: ライブ3D都市背景の上に左寄せダークグラス調で配置するシネマティックタイトル画面。
 * 背景の富士山・大通り・自宅エリアが広く映える構成で、タッチ操作とキーボード（上下＋Enter/Esc）に両対応。
 */
export function TitleScreen({
  saveSummary,
  hasActiveSession,
  subModalOpen,
  onContinue,
  onNewGame,
  onOpenSettings,
  onOpenGuide,
}: TitleScreenProps) {
  const showContinue = saveSummary.hasSave || hasActiveSession;
  const [confirmNewGameOpen, setConfirmNewGameOpen] = useState(false);

  const items: TitleMenuItem[] = useMemo(() => {
    const list: TitleMenuItem[] = [];
    if (showContinue) {
      list.push({
        id: 'continue',
        label: 'つづきから',
        enLabel: 'CONTINUE',
        isPrimary: true,
      });
    }
    list.push({
      id: 'new_game',
      label: 'はじめから',
      enLabel: 'NEW GAME',
      isPrimary: !showContinue,
    });
    list.push({
      id: 'settings',
      label: '設定',
      enLabel: 'SETTINGS',
    });
    list.push({
      id: 'guide',
      label: '操作ガイド',
      enLabel: 'HOW TO PLAY',
    });
    return list;
  }, [showContinue]);

  const [selectedIndex, setSelectedIndex] = useState(0);

  useEffect(() => {
    if (selectedIndex >= items.length) {
      setSelectedIndex(0);
    }
  }, [items.length, selectedIndex]);

  const triggerItem = (id: TitleMenuItemId) => {
    switch (id) {
      case 'continue':
        onContinue();
        break;
      case 'new_game':
        if (saveSummary.hasSave) {
          setConfirmNewGameOpen(true);
        } else {
          onNewGame();
        }
        break;
      case 'settings':
        onOpenSettings();
        break;
      case 'guide':
        onOpenGuide();
        break;
    }
  };

  // 外部キーボード操作（上下キー＋Enter / Esc）
  useEffect(() => {
    if (subModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (confirmNewGameOpen) {
        if (e.code === 'Escape') {
          e.preventDefault();
          setConfirmNewGameOpen(false);
        } else if (e.code === 'Enter') {
          e.preventDefault();
          setConfirmNewGameOpen(false);
          onNewGame();
        }
        return;
      }

      if (e.code === 'ArrowUp' || e.code === 'KeyW') {
        e.preventDefault();
        setSelectedIndex((prev) => (prev - 1 + items.length) % items.length);
      } else if (e.code === 'ArrowDown' || e.code === 'KeyS') {
        e.preventDefault();
        setSelectedIndex((prev) => (prev + 1) % items.length);
      } else if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        const item = items[selectedIndex];
        if (item) {
          triggerItem(item.id);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [confirmNewGameOpen, items, onNewGame, selectedIndex, subModalOpen]);

  return (
    <div
      className="ui1-title-overlay"
      onPointerDown={(e) => e.stopPropagation()}
    >
      {/* 背景の都市を邪魔しない控えめな左側グラデーションビネット */}
      <div className="ui1-title-vignette" aria-hidden="true" />

      <aside className="ui1-title-panel" aria-label="タイトルメニュー">
        <div className="ui1-title-accent-line" aria-hidden="true" />

        <header className="ui1-title-header">
          <div className="ui1-title-eyebrow">OPEN WORLD DRIVING &amp; LIFE</div>
          <h1 className="ui1-title-logo">
            <span className="ui1-title-logo-top">PROJECT</span>
            <span className="ui1-title-logo-main">REAL CITY</span>
          </h1>
        </header>

        {saveSummary.hasSave && (
          <div className="ui1-save-summary-card" aria-label="セーブデータの概要">
            <div className="ui1-save-summary-row">
              <span className="ui1-save-rank-pill">
                Lv.{saveSummary.cityRankLevel} {saveSummary.cityRankTitle}
              </span>
              <span className="ui1-save-time">{saveSummary.updatedAtLabel}</span>
            </div>
            <div className="ui1-save-metrics">
              <span>所持金 {formatYen(saveSummary.walletBalance)}</span>
              <span>
                ガレージ {saveSummary.garageStoredCount}/{saveSummary.maxGarageSlots}台
              </span>
            </div>
          </div>
        )}

        <nav className="ui1-title-menu" aria-label="メインメニュー">
          {items.map((item, idx) => {
            const isSelected = idx === selectedIndex;
            return (
              <button
                key={item.id}
                type="button"
                className={`ui1-title-menu-btn${item.isPrimary ? ' is-primary' : ''}${
                  isSelected ? ' is-focused' : ''
                }`}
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

        <div className="ui1-title-hint">
          タップ または ↑↓ / Enter で選択
        </div>
      </aside>

      {/* 既存セーブ保護用「はじめから」確認ダイアログ */}
      {confirmNewGameOpen && (
        <div
          className="ui1-modal-backdrop"
          role="alertdialog"
          aria-modal="true"
          aria-label="セーブデータ初期化の確認"
          onClick={() => setConfirmNewGameOpen(false)}
        >
          <div
            className="ui1-modal-card ui1-confirm-card"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="ui1-modal-kicker is-warn">NEW GAME CONFIRM</div>
            <h2 className="ui1-modal-title">最初から始めますか？</h2>
            <p className="ui1-confirm-body">
              保存データを初期化して最初から始めますか？
              <br />
              所持金・ガレージ保管車両・ミッション戦績がリセットされます。
              <br />
              <span className="ui1-confirm-sub">
                ※ 画質・音量・カメラ感度などの設定データは維持されます。
              </span>
            </p>
            <div className="ui1-confirm-actions">
              <button
                type="button"
                className="ui1-secondary-action-btn"
                onClick={() => setConfirmNewGameOpen(false)}
              >
                キャンセル
              </button>
              <button
                type="button"
                className="ui1-danger-action-btn"
                onClick={() => {
                  setConfirmNewGameOpen(false);
                  onNewGame();
                }}
              >
                初期化して始める
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
