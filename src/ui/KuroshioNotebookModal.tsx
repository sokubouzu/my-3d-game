import { useEffect, useState } from 'react';
import {
  KUROSHIO_CLUE_CATALOG,
  KUROSHIO_FRAGMENT_CATALOG,
  KUROSHIO_TOTAL_FRAGMENTS,
  getKuroshioStageGuide,
  type KuroshioFragmentId,
  type KuroshioStage,
} from '../gameplay/kuroshioMysteryLogic';

export interface KuroshioNotebookModalProps {
  open: boolean;
  stage: KuroshioStage;
  discoveredClueIds: readonly string[];
  foundFragments: readonly KuroshioFragmentId[];
  completedAtIso?: string | null;
  compassUnlocked?: boolean;
  onOpenNewspaper?: () => void;
  onOpenCaptainWill?: () => void;
  onClose: () => void;
}

type NotebookTab = 'mystery' | 'clues' | 'hints';

/**
 * PHASE 6-ISLAND3a / 3c: アンティーク航海日誌風『黒潮の冒険手帳』モーダル。
 * - 3セクション構成：いまの なぞ / しょうげん メモ / ヒント（初期完全折りたたみ・1段階ずつ開示）
 * - クリア後は「東京ベイ新聞・号外」と「クロシオ船長の最後の遺言」をいつでも再閲覧可能。
 */
export function KuroshioNotebookModal({
  open,
  stage,
  discoveredClueIds,
  foundFragments,
  completedAtIso,
  compassUnlocked,
  onOpenNewspaper,
  onOpenCaptainWill,
  onClose,
}: KuroshioNotebookModalProps) {
  const [activeTab, setActiveTab] = useState<NotebookTab>('mystery');
  const [revealedHintLevel, setRevealedHintLevel] = useState<0 | 1 | 2 | 3>(0);

  // 閉じたら／ステージが進んだらヒント開示を自動リセット（ネタバレ防止）
  useEffect(() => {
    setRevealedHintLevel(0);
  }, [open, stage]);

  if (!open) return null;

  const guide = getKuroshioStageGuide(stage);
  const foundSet = new Set<KuroshioFragmentId>(foundFragments);
  const clueSet = new Set<string>(discoveredClueIds);

  return (
    <div
      className="kuroshio-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="くろしお の ぼうけん てちょう"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="kuroshio-notebook-modal">
        <div className="kuroshio-notebook-header">
          <div>
            <div className="kuroshio-notebook-badge-row">
              <span className="kuroshio-act-badge">{guide.actBadge}</span>
              <span className="kuroshio-progress-pill">
                もんしょう {foundSet.size} / {KUROSHIO_TOTAL_FRAGMENTS}
              </span>
            </div>
            <h2 className="kuroshio-notebook-title">
              📜 くろしお の ぼうけん てちょう
            </h2>
          </div>
          <button
            type="button"
            className="kuroshio-close-btn"
            onClick={onClose}
            aria-label="てちょう を とじる"
          >
            とじる
          </button>
        </div>

        <div className="kuroshio-notebook-tabs" role="tablist" aria-label="てちょう の ページ">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'mystery'}
            className={`kuroshio-tab-btn${activeTab === 'mystery' ? ' is-active' : ''}`}
            onClick={() => setActiveTab('mystery')}
          >
            🗺️ いまの なぞ
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'clues'}
            className={`kuroshio-tab-btn${activeTab === 'clues' ? ' is-active' : ''}`}
            onClick={() => setActiveTab('clues')}
          >
            🗣️ しょうげん ({clueSet.size}/{KUROSHIO_CLUE_CATALOG.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'hints'}
            className={`kuroshio-tab-btn${activeTab === 'hints' ? ' is-active' : ''}`}
            onClick={() => setActiveTab('hints')}
          >
            💡 ヒント
          </button>
        </div>

        <div className="kuroshio-notebook-body">
          {activeTab === 'mystery' && (
            <div className="kuroshio-section">
              <div className="kuroshio-objective-box">
                <div className="kuroshio-objective-title">{guide.title}</div>
                <p className="kuroshio-objective-text">{guide.objective}</p>
              </div>

              <div className="kuroshio-cipher-box">
                <div className="kuroshio-cipher-title">{guide.cipherTitle}</div>
                {guide.cipherLines.map((line, i) => (
                  <p key={i} className="kuroshio-cipher-line">
                    {line}
                  </p>
                ))}
              </div>

              {guide.nextPhaseNote && (
                <div className="kuroshio-next-phase-banner">
                  ✨ {guide.nextPhaseNote}
                </div>
              )}

              {(stage === 'completed' || compassUnlocked) && (onOpenNewspaper || onOpenCaptainWill) && (
                <div className="kuroshio-archive-box">
                  <div className="kuroshio-archive-title">
                    👑 発見のきろく（いつでも よみかえせるよ！）
                    {completedAtIso && (
                      <span className="kuroshio-archive-date">
                        {(() => {
                          const d = new Date(completedAtIso);
                          return Number.isNaN(d.getTime())
                            ? ''
                            : ` ・ ${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()} かんけつ`;
                        })()}
                      </span>
                    )}
                  </div>
                  <div className="kuroshio-archive-actions">
                    {onOpenNewspaper && (
                      <button
                        type="button"
                        className="kuroshio-archive-btn is-newspaper"
                        onClick={onOpenNewspaper}
                      >
                        📰 東京ベイ新聞・号外 を よむ
                      </button>
                    )}
                    {onOpenCaptainWill && (
                      <button
                        type="button"
                        className="kuroshio-archive-btn is-will"
                        onClick={onOpenCaptainWill}
                      >
                        📜 クロシオ船長 の 最後の遺言
                      </button>
                    )}
                  </div>
                </div>
              )}

              <div className="kuroshio-fragments-heading">
                4つ の れきし だんぺん（ふういん せきひ の もんしょう）
              </div>
              <div className="kuroshio-fragments-grid">
                {KUROSHIO_FRAGMENT_CATALOG.map((frag) => {
                  const unlocked = foundSet.has(frag.id);
                  return (
                    <article
                      key={frag.id}
                      className={`kuroshio-fragment-card${
                        unlocked ? ' is-unlocked' : ' is-sealed'
                      }`}
                    >
                      <div className="kuroshio-fragment-top">
                        <span className="kuroshio-fragment-icon" aria-hidden="true">
                          {unlocked ? frag.icon : '🔒'}
                        </span>
                        <div>
                          <div className="kuroshio-fragment-name">
                            {unlocked ? frag.fullTitle : `${frag.shortName} の ふういん`}
                          </div>
                          <div className="kuroshio-fragment-source">
                            {unlocked ? frag.sourceLabel : 'みはっけん の ふういん'}
                          </div>
                        </div>
                      </div>
                      <p className="kuroshio-fragment-text">
                        {unlocked ? frag.inscription : frag.lockedHint}
                      </p>
                      {unlocked && (
                        <p className="kuroshio-fragment-summary">{frag.summary}</p>
                      )}
                    </article>
                  );
                })}
              </div>
            </div>
          )}

          {activeTab === 'clues' && (
            <div className="kuroshio-section">
              <p className="kuroshio-note-sub">
                しま の ひと たち に はなしかける と「うわさ の いわかん」が じどう で きろく されるよ。
                （ぜんいん と はなさなくても、あんごうし の かんさつ だけ で とく こと も できるよ！）
              </p>
              <div className="kuroshio-clues-list">
                {KUROSHIO_CLUE_CATALOG.map((clue) => {
                  const found = clueSet.has(clue.id);
                  return (
                    <article
                      key={clue.id}
                      className={`kuroshio-clue-card${found ? ' is-found' : ' is-hidden'}`}
                    >
                      <div className="kuroshio-clue-top">
                        <span className="kuroshio-clue-speaker">
                          {found ? `🗣️ ${clue.speakerLabel}` : '❔ まだ きいて いない しょうげん'}
                        </span>
                        <span className="kuroshio-clue-area">{clue.areaLabel}</span>
                      </div>
                      <div className="kuroshio-clue-title">
                        {found ? clue.title : '？？？'}
                      </div>
                      <p className="kuroshio-clue-text">
                        {found
                          ? clue.summary
                          : `「${clue.areaLabel}」に いる ひと に はなしかけて みよう！`}
                      </p>
                    </article>
                  );
                })}
              </div>
            </div>
          )}

          {activeTab === 'hints' && (
            <div className="kuroshio-section">
              <div className="kuroshio-hints-intro">
                なぞ が わからなく なった とき だけ、1だんかい ずつ ひらいて みてね！
                （はじめ は すべて とじて いるから、じぶん で かんがえる のも たのしいよ。）
              </div>

              <div className="kuroshio-hints-list">
                {[0, 1, 2].map((idx) => {
                  const level = (idx + 1) as 1 | 2 | 3;
                  const unlocked = revealedHintLevel >= level;
                  const canRevealNext = revealedHintLevel === idx;
                  const label =
                    level === 1
                      ? 'ヒント 1（ほうこうせい）'
                      : level === 2
                        ? 'ヒント 2（ぐたいてき な てがかり）'
                        : 'ヒント 3（ほぼ こたえ の きゅうさい）';
                  return (
                    <div
                      key={level}
                      className={`kuroshio-hint-card${unlocked ? ' is-open' : ''}`}
                    >
                      <div className="kuroshio-hint-header">
                        <span className="kuroshio-hint-label">{label}</span>
                        {!unlocked && (
                          <button
                            type="button"
                            className="kuroshio-hint-reveal-btn"
                            disabled={!canRevealNext}
                            onClick={() => setRevealedHintLevel(level)}
                          >
                            {canRevealNext
                              ? `ヒント${level} を ひらく`
                              : `さき に ヒント${level - 1} を ひらこう`}
                          </button>
                        )}
                      </div>
                      {unlocked && (
                        <p className="kuroshio-hint-text">{guide.hints[idx]}</p>
                      )}
                    </div>
                  );
                })}
              </div>

              {revealedHintLevel > 0 && (
                <div className="kuroshio-hints-reset-row">
                  <button
                    type="button"
                    className="kuroshio-hint-collapse-btn"
                    onClick={() => setRevealedHintLevel(0)}
                  >
                    ヒント を すべて とじる
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
