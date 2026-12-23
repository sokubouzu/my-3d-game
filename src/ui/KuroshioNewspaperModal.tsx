import { KUROSHIO_NEWSPAPER_EXTRA_CONTENT } from '../gameplay/kuroshioMysteryLogic';

export interface KuroshioNewspaperModalProps {
  open: boolean;
  animateSpin: boolean;
  completedAtIso: string | null;
  onClose: () => void;
}

function formatJapaneseIssueDate(iso: string | null): string {
  if (!iso) return '特別号外・発行';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '特別号外・発行';
  return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日 発行`;
}

/**
 * PHASE 6-ISLAND3c: 『東京ベイ新聞・号外』全画面ドーン演出モーダル。
 * - 初回発見時は紙面がくるっと回転＆拡大して登場（軽量CSSアニメーション）。
 * - クリア後は手帳や案内所記念ボードからいつでも再閲覧可能。
 */
export function KuroshioNewspaperModal({
  open,
  animateSpin,
  completedAtIso,
  onClose,
}: KuroshioNewspaperModalProps) {
  if (!open) return null;

  const content = KUROSHIO_NEWSPAPER_EXTRA_CONTENT;
  const dateLabel = formatJapaneseIssueDate(completedAtIso);

  return (
    <div
      className="kuroshio-modal-backdrop is-newspaper"
      role="dialog"
      aria-modal="true"
      aria-label="東京ベイ新聞・号外"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <article
        className={`kuroshio-newspaper-modal${
          animateSpin ? ' is-spin-in' : ''
        }`}
      >
        {/* 題字ヘッダー */}
        <header className="kuroshio-np-masthead">
          <div className="kuroshio-np-meta-row">
            <span>{dateLabel}</span>
            <span>しおかぜじま 歴史大発見 特集</span>
          </div>
          <div className="kuroshio-np-title-row">
            <div className="kuroshio-np-title-group">
              <div className="kuroshio-np-kana">{content.mastheadKana}</div>
              <h2 className="kuroshio-np-masthead-title">{content.mastheadTitle}</h2>
            </div>
            <div className="kuroshio-np-stamp" aria-label="号外">
              <span>{content.stampLabel}</span>
            </div>
          </div>
        </header>

        {/* 特大見出し */}
        <div className="kuroshio-np-headline-box">
          <h3 className="kuroshio-np-headline">{content.headline}</h3>
          <div className="kuroshio-np-subheadline">{content.subheadline}</div>
        </div>

        {/* 段組み記事＋博物館館長コメント */}
        <div className="kuroshio-np-columns">
          <div className="kuroshio-np-col is-lead">
            <p className="kuroshio-np-lead">{content.leadParagraph}</p>
            {content.articleParagraphs.map((para, i) => (
              <p key={i} className="kuroshio-np-para">
                {para}
              </p>
            ))}
          </div>

          <aside className="kuroshio-np-col is-side">
            <div className="kuroshio-np-photo-box" aria-hidden="true">
              <div className="kuroshio-np-photo-scene">
                <span className="kuroshio-np-photo-icon">🧭</span>
                <span className="kuroshio-np-photo-subicon">🏴‍☠️✨</span>
              </div>
              <div className="kuroshio-np-photo-caption">
                ▲ 海賊の入り江奥から姿を現した伝説の『蒼海の羅針盤』と黄金宝箱
              </div>
            </div>

            <div className="kuroshio-np-curator-box">
              <div className="kuroshio-np-curator-label">
                🏛️ {content.museumSpeaker} の コメント
              </div>
              <p className="kuroshio-np-curator-text">{content.museumComment}</p>
            </div>
          </aside>
        </div>

        {/* 獲得報酬サマリー */}
        <section className="kuroshio-np-rewards" aria-label="かくとく ほうしゅう">
          <div className="kuroshio-np-rewards-title">
            👑 発見者への とくべつ 報奨・えいえん の とくてん
          </div>
          <div className="kuroshio-np-rewards-grid">
            {content.rewards.map((item, i) => (
              <div key={i} className="kuroshio-np-reward-pill">
                <span className="kuroshio-np-reward-icon" aria-hidden="true">
                  {item.icon}
                </span>
                <div>
                  <div className="kuroshio-np-reward-label">{item.label}</div>
                  <div className="kuroshio-np-reward-sub">{item.sub}</div>
                </div>
              </div>
            ))}
          </div>
        </section>

        <footer className="kuroshio-np-footer">
          <button
            type="button"
            className="kuroshio-np-close-btn"
            onClick={onClose}
          >
            {animateSpin ? '🎉 しおかぜじま へ もどる！' : 'とじる'}
          </button>
        </footer>
      </article>
    </div>
  );
}
