import { useEffect } from 'react';
import {
  WATERCRAFT_COURSES,
  WATERCRAFT_MODE_ORDER,
  formatWatercraftTimeMs,
  type IslandWatercraftSaveRecord,
  type WatercraftFinishOutcome,
  type WatercraftModeId,
  type WatercraftSharkGameOverInfo,
} from '../gameplay/islandWatercraftLogic';

export interface IslandWatercraftModalProps {
  menuOpen: boolean;
  result: WatercraftFinishOutcome | null;
  sharkGameOver: WatercraftSharkGameOverInfo | null;
  records: IslandWatercraftSaveRecord;
  isRiding: boolean;
  goldSkinUnlocked?: boolean;
  goldSkinEnabled?: boolean;
  onToggleGoldSkin?: () => void;
  onSelectMode: (mode: WatercraftModeId) => void;
  onCloseMenu: () => void;
  onOpenMenuFromResult: () => void;
  onReturnToPier: () => void;
}

/**
 * PHASE 6-ISLAND2a / FIX-ISLAND2a-POLISH / PHASE 6-ISLAND3c: しおかぜじま 水上バイク コース選択モーダル・
 * クロシオ・ゴールド特別仕様切替・海上リングチャレンジ リザルト・ホオジロザメ襲撃ゲームオーバー画面。
 */
export function IslandWatercraftModal({
  menuOpen,
  result,
  sharkGameOver,
  records,
  isRiding,
  goldSkinUnlocked = false,
  goldSkinEnabled = false,
  onToggleGoldSkin,
  onSelectMode,
  onCloseMenu,
  onOpenMenuFromResult,
  onReturnToPier,
}: IslandWatercraftModalProps) {
  const showResult = result !== null && !menuOpen;
  const showSharkGameOver = sharkGameOver !== null && !menuOpen && !showResult;
  const isOpen = menuOpen || showResult || showSharkGameOver;

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        e.preventDefault();
        if (menuOpen) {
          onCloseMenu();
        } else if (showResult || showSharkGameOver) {
          onReturnToPier();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, menuOpen, showResult, showSharkGameOver, onCloseMenu, onReturnToPier]);

  if (!isOpen) return null;

  if (showSharkGameOver && sharkGameOver) {
    const reasonText =
      sharkGameOver.reason === 'lingered'
        ? 'きけんゾーンで ゆっくりしすぎたよ！ つぎは ターボブーストで いっきに ふりきろう！'
        : 'ホオジロザメの しょうめんに ぶつかってしまったよ！ おおきく よけて にげよう！';
    return (
      <div
        className="island-wc-modal-backdrop is-shark-gameover"
        role="dialog"
        aria-modal="true"
        aria-label="ホオジロザメに おそわれた！"
      >
        <div className="island-wc-modal-card is-result is-shark-gameover">
          <div className="island-wc-gameover-badge">🦈 GAME OVER</div>
          <h2 className="island-wc-gameover-title">ホオジロザメに おそわれた！</h2>
          <p className="island-wc-gameover-desc">
            {reasonText}
            <br />
            <span className="island-wc-gameover-safe">
              🪙 おかねは へらないよ！ あんしんして もう1かい あそぼう！
            </span>
          </p>

          {sharkGameOver.isChallenge && (
            <div className="island-wc-gameover-progress">
              <span>{sharkGameOver.courseTitle}</span>
              <span>
                つうかリング：<strong>{sharkGameOver.passedRings}</strong> /{' '}
                {sharkGameOver.totalRings}（みクリア）
              </span>
            </div>
          )}

          <div
            className={`island-wc-result-actions${
              sharkGameOver.isChallenge ? '' : ' is-two-col'
            }`}
          >
            {sharkGameOver.isChallenge ? (
              <>
                <button
                  type="button"
                  className="island-wc-action-btn is-primary"
                  onClick={() => onSelectMode(sharkGameOver.mode)}
                >
                  🔄 もう1かい チャレンジ
                </button>
                <button
                  type="button"
                  className="island-wc-action-btn is-secondary"
                  onClick={onOpenMenuFromResult}
                >
                  🗺️ コースを えらぶ
                </button>
                <button
                  type="button"
                  className="island-wc-action-btn is-pier is-span-full"
                  onClick={onReturnToPier}
                >
                  ⚓ さんばしへ もどる
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  className="island-wc-action-btn is-primary"
                  onClick={() => onSelectMode('free_ride')}
                >
                  🌊 もう1かい うみへ でる
                </button>
                <button
                  type="button"
                  className="island-wc-action-btn is-pier"
                  onClick={onReturnToPier}
                >
                  ⚓ さんばしへ もどる
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (showResult && result) {
    const course = WATERCRAFT_COURSES[result.courseId];
    return (
      <div
        className="island-wc-modal-backdrop"
        role="dialog"
        aria-modal="true"
        aria-label="かいじょう リングチャレンジ けっか"
      >
        <div className={`island-wc-modal-card is-result is-rank-${result.rank.toLowerCase()}`}>
          <div className="island-wc-result-badge">🏁 チャレンジ クリア！</div>
          <h2 className="island-wc-result-course">{course.title}</h2>

          <div className="island-wc-result-hero">
            <div className={`island-wc-rank-seal is-rank-${result.rank.toLowerCase()}`}>
              <span className="island-wc-rank-label">RANK</span>
              <span className="island-wc-rank-letter">{result.rank}</span>
            </div>

            <div className="island-wc-result-stats">
              <div className="island-wc-stat-row">
                <span className="island-wc-stat-key">クリアタイム</span>
                <span className="island-wc-stat-val">
                  {formatWatercraftTimeMs(result.elapsedMs)}
                  {result.isNewBestTime && (
                    <span className="island-wc-new-best">NEW BEST!</span>
                  )}
                </span>
              </div>
              <div className="island-wc-stat-row">
                <span className="island-wc-stat-key">さいだい コンボ</span>
                <span className="island-wc-stat-val">🔥 {result.maxCombo} コンボ</span>
              </div>
              <div className="island-wc-stat-row">
                <span className="island-wc-stat-key">Sランク もくひょう</span>
                <span className="island-wc-stat-val is-sub">
                  {formatWatercraftTimeMs(course.sRankMs)} いない
                </span>
              </div>
            </div>
          </div>

          <div className="island-wc-reward-strip">
            <span className="island-wc-reward-pill">
              🪙 クリアほうしゅう +¥{result.clearRewardYen.toLocaleString('en-US')}
            </span>
            {result.firstSBonusYen > 0 && (
              <span className="island-wc-reward-pill is-s-bonus">
                👑 はつ Sランク ボーナス +¥
                {result.firstSBonusYen.toLocaleString('en-US')}
              </span>
            )}
          </div>

          <div className="island-wc-result-actions">
            <button
              type="button"
              className="island-wc-action-btn is-primary"
              onClick={() => onSelectMode(result.courseId)}
            >
              🔄 もういちど
            </button>
            <button
              type="button"
              className="island-wc-action-btn is-secondary"
              onClick={onOpenMenuFromResult}
            >
              🗺️ コースへんこう
            </button>
            <button
              type="button"
              className="island-wc-action-btn is-free"
              onClick={() => onSelectMode('free_ride')}
            >
              🌊 フリーライド
            </button>
            <button
              type="button"
              className="island-wc-action-btn is-pier"
              onClick={onReturnToPier}
            >
              ⚓ さんばしへ もどる
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className="island-wc-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="すいじょうバイク コースせんたく"
      onClick={(e) => {
        if (e.target === e.currentTarget) onCloseMenu();
      }}
    >
      <div className="island-wc-modal-card">
        <div className="island-wc-modal-header">
          <div>
            <div className="island-wc-modal-kicker">
              🚤 しおかぜじま マリンスポーツ
            </div>
            <h2 className="island-wc-modal-title">
              すいじょうバイク ＆ かいじょう リングチャレンジ
            </h2>
          </div>
          <button
            type="button"
            className="island-wc-close-btn"
            onClick={onCloseMenu}
            aria-label="とじる"
          >
            ✕ とじる
          </button>
        </div>

        <div className="island-wc-controls-tip">
          <span>🎮 ◀▶ / A・D：ハンドル</span>
          <span>🚀 ACCEL / W：かそく</span>
          <span>⚡ BOOST / Shift：ターボ</span>
          <span>💨 こうそく せんかい：ドリフトで ゲージかいふく！</span>
        </div>

        {goldSkinUnlocked && onToggleGoldSkin && (
          <div className="island-wc-skin-bar" role="group" aria-label="すいじょうバイク カラーきりかえ">
            <div className="island-wc-skin-info">
              <span className="island-wc-skin-label">
                {goldSkinEnabled
                  ? '👑 とくべつ しよう：クロシオ・ゴールド ON'
                  : '🚤 つうじょう カラー（ゴールドへ きりかえ OK！）'}
              </span>
              <span className="island-wc-skin-sub">
                ゴールド仕様：最高速・かそく＆ジャンプ +7%！
              </span>
            </div>
            <div className="island-wc-skin-btns">
              <button
                type="button"
                className={`island-wc-skin-btn${!goldSkinEnabled ? ' is-active' : ''}`}
                aria-pressed={!goldSkinEnabled}
                onClick={() => {
                  if (goldSkinEnabled) onToggleGoldSkin();
                }}
              >
                つうじょう
              </button>
              <button
                type="button"
                className={`island-wc-skin-btn is-gold${goldSkinEnabled ? ' is-active' : ''}`}
                aria-pressed={goldSkinEnabled}
                onClick={() => {
                  if (!goldSkinEnabled) onToggleGoldSkin();
                }}
              >
                👑 クロシオ・ゴールド
              </button>
            </div>
          </div>
        )}

        <div className="island-wc-course-grid">
          {WATERCRAFT_MODE_ORDER.map((modeId) => {
            const c = WATERCRAFT_COURSES[modeId];
            const bestMs = c.isChallenge ? records.bestTimesMs[modeId] : undefined;
            const bestRank = c.isChallenge ? records.bestRanks[modeId] : undefined;
            const sClaimed =
              c.isChallenge && records.firstSBonusClaimed[modeId] === true;

            return (
              <button
                key={modeId}
                type="button"
                className={`island-wc-course-card is-mode-${modeId}`}
                onClick={() => onSelectMode(modeId)}
              >
                <div className="island-wc-course-top">
                  <span className="island-wc-course-diff">{c.difficultyLabel}</span>
                  {c.isChallenge && (
                    <span className="island-wc-course-rings">
                      ⭕ {c.rings.length}リング
                      {c.obstacleBuoys.length > 0
                        ? ` ＋ 🚧${c.obstacleBuoys.length}`
                        : ''}
                    </span>
                  )}
                </div>
                <div className="island-wc-course-title">{c.title}</div>
                <div className="island-wc-course-sub">{c.subtitle}</div>
                <div className="island-wc-course-desc">{c.description}</div>

                {c.isChallenge ? (
                  <div className="island-wc-course-meta">
                    <span>
                      Sもくひょう: <strong>{formatWatercraftTimeMs(c.sRankMs)}</strong>
                    </span>
                    <span>
                      ベスト:{' '}
                      <strong>
                        {bestMs !== undefined
                          ? `${formatWatercraftTimeMs(bestMs)} (${bestRank ?? '-'})`
                          : 'みクリア'}
                      </strong>
                    </span>
                    <span className={sClaimed ? 'is-claimed' : 'is-bonus-open'}>
                      {sClaimed
                        ? '👑 はつSボーナス ゲットずみ'
                        : `👑 はつS +¥${c.firstSBonusYen.toLocaleString('en-US')}`}
                    </span>
                  </div>
                ) : (
                  <div className="island-wc-course-meta">
                    <span>🌊 じかん せいげん なし</span>
                    <span>🦈 サメや とうだいを うみから ながめよう！</span>
                  </div>
                )}
              </button>
            );
          })}
        </div>

        {isRiding && (
          <div className="island-wc-footer-row">
            <button
              type="button"
              className="island-wc-action-btn is-pier"
              onClick={onReturnToPier}
            >
              ⚓ すいじょうバイクを おりて さんばしへ もどる
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
