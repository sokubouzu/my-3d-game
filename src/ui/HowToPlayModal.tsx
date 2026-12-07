import { useEffect } from 'react';

export interface HowToPlayModalProps {
  open: boolean;
  onClose: () => void;
}

/**
 * PHASE 5-UI1: iPad タッチ操作・外部キーボード操作を 1 画面で見やすく整理した操作ガイドモーダル。
 */
export function HowToPlayModal({ open, onClose }: HowToPlayModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Escape' || e.code === 'Enter') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="ui1-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="操作ガイド"
      onPointerDown={(e) => e.stopPropagation()}
      onClick={onClose}
    >
      <div
        className="ui1-modal-card ui1-guide-card"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="ui1-modal-header">
          <div>
            <div className="ui1-modal-kicker">HOW TO PLAY</div>
            <h2 className="ui1-modal-title">操作ガイド</h2>
          </div>
          <button
            type="button"
            className="ui1-modal-close-btn"
            onClick={onClose}
            aria-label="操作ガイドを閉じる"
          >
            ✕
          </button>
        </div>

        <div className="ui1-guide-grid">
          {/* 左カラム: iPad タッチ操作 */}
          <section className="ui1-guide-col" aria-label="iPad タッチ操作">
            <h3 className="ui1-guide-col-title">📱 iPad タッチ操作</h3>
            <dl className="ui1-guide-list">
              <div className="ui1-guide-row">
                <dt>移動 / 操舵</dt>
                <dd>画面左側の仮想スティック（運転時は左右ステア）</dd>
              </div>
              <div className="ui1-guide-row">
                <dt>視点回転</dt>
                <dd>画面右側の空きスペースをスワイプ</dd>
              </div>
              <div className="ui1-guide-row">
                <dt>ダッシュ / ジャンプ</dt>
                <dd>右下の「RUN」長押し・ジャンプボタン</dd>
              </div>
              <div className="ui1-guide-row">
                <dt>車両の乗降・運転</dt>
                <dd>車・バイク・自転車の近くで「乗る / 降りる」、右下アクセル＆ブレーキ</dd>
              </div>
              <div className="ui1-guide-row">
                <dt>自宅・街ギミック</dt>
                <dd>TV・水道・冷蔵庫・トイレ・2F浴室・ベッド・自販機・公園遊具は接近時に専用ボタン表示</dd>
              </div>
              <div className="ui1-guide-row">
                <dt>メニュー / ミッション</dt>
                <dd>左上「MENU」でポーズ、右上「🏠 自宅」「📋 ミッション」</dd>
              </div>
            </dl>
          </section>

          {/* 右カラム: キーボード＆マウス操作 */}
          <section className="ui1-guide-col" aria-label="キーボード・マウス操作">
            <h3 className="ui1-guide-col-title">⌨️ キーボード・マウス操作</h3>
            <dl className="ui1-guide-list">
              <div className="ui1-guide-row">
                <dt><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> / 矢印</dt>
                <dd>徒歩移動・車両のアクセル / ブレーキ / ステア</dd>
              </div>
              <div className="ui1-guide-row">
                <dt>マウスドラッグ</dt>
                <dd>カメラ視点回転（ホイールで距離調整）</dd>
              </div>
              <div className="ui1-guide-row">
                <dt><kbd>Shift</kbd> / <kbd>Space</kbd></dt>
                <dd>ダッシュ（徒歩）・ジャンプ / サイドブレーキ（運転）</dd>
              </div>
              <div className="ui1-guide-row">
                <dt><kbd>E</kbd> または <kbd>F</kbd></dt>
                <dd>乗降・自宅ギミック（TV/水道/冷蔵庫/トイレ/浴室/ベッド/ガレージ）・街歩き操作</dd>
              </div>
              <div className="ui1-guide-row">
                <dt><kbd>H</kbd> / <kbd>B</kbd></dt>
                <dd>クラクション・自転車ベル</dd>
              </div>
              <div className="ui1-guide-row">
                <dt><kbd>J</kbd> / <kbd>Esc</kbd></dt>
                <dd>ミッションメニュー開閉 / ポーズメニュー開閉</dd>
              </div>
            </dl>
          </section>
        </div>

        <div className="ui1-modal-footer">
          <span className="ui1-modal-foot-note">
            自宅では玄関で自動的に靴を脱ぎ、2Fベッドで休憩＆セーブできます
          </span>
          <button
            type="button"
            className="ui1-primary-action-btn"
            onClick={onClose}
          >
            閉じる
          </button>
        </div>
      </div>
    </div>
  );
}
